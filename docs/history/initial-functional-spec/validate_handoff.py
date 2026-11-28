"""Dependency-free structural checks for the specification handoff.
This is not a full OpenAPI conformance validator or an application test suite.
"""
from pathlib import Path
from decimal import Decimal
from datetime import datetime
import json,re,uuid,csv,sys
BASE=Path(__file__).resolve().parent

def pointer(root, ref):
    assert ref.startswith('#/'), 'Unexpected external reference: '+ref
    value=root
    for part in ref[2:].split('/'):
        value=value[part.replace('~1','/').replace('~0','~')]
    return value

def walk_refs(value, root):
    if isinstance(value,dict):
        if '$ref' in value:pointer(root,value['$ref'])
        for child in value.values():walk_refs(child,root)
    elif isinstance(value,list):
        for child in value:walk_refs(child,root)

def validate(value,schema,root,path='$'):
    if schema is True:return
    assert schema is not False,path+' disallowed'
    if '$ref' in schema:return validate(value,pointer(root,schema['$ref']),root,path)
    if 'anyOf' in schema:
        errors=[]
        for choice in schema['anyOf']:
            try:validate(value,choice,root,path);return
            except (AssertionError,ValueError) as error:errors.append(str(error))
        raise AssertionError(path+' no anyOf alternative: '+'; '.join(errors))
    if 'enum' in schema:assert value in schema['enum'],path+' enum'
    if 'const' in schema:assert value==schema['const'],path+' const'
    types=schema.get('type',[]);types=[types] if isinstance(types,str) else types
    def istype(t):
        return {'null':lambda:value is None,'object':lambda:isinstance(value,dict),'array':lambda:isinstance(value,list),'string':lambda:isinstance(value,str),'integer':lambda:isinstance(value,int) and not isinstance(value,bool),'number':lambda:isinstance(value,(int,float)) and not isinstance(value,bool),'boolean':lambda:isinstance(value,bool)}[t]()
    if types:assert any(istype(t) for t in types),path+' wrong type'
    if value is None:return
    if isinstance(value,dict):
        props=schema.get('properties',{})
        for name in schema.get('required',[]):assert name in value,path+' missing '+name
        for name,child in value.items():
            if name in props:validate(child,props[name],root,path+'.'+name)
            else:
                additional=schema.get('additionalProperties',True)
                assert additional is not False,path+' unknown '+name
                if isinstance(additional,dict):validate(child,additional,root,path+'.'+name)
    if isinstance(value,list):
        assert len(value)>=schema.get('minItems',0),path+' minItems'
        for index,child in enumerate(value):validate(child,schema.get('items',True),root,path+'['+str(index)+']')
        if schema.get('uniqueItems'):assert len({json.dumps(x,sort_keys=True) for x in value})==len(value),path+' duplicates'
    if isinstance(value,str):
        assert len(value)>=schema.get('minLength',0),path+' minLength'
        assert len(value)<=schema.get('maxLength',10**9),path+' maxLength'
        if 'pattern' in schema:assert re.search(schema['pattern'],value),path+' pattern'
        if schema.get('format')=='uuid':uuid.UUID(value)
        if schema.get('format')=='date-time':datetime.fromisoformat(value.replace('Z','+00:00'))
        if schema.get('format')=='date':datetime.strptime(value,'%Y-%m-%d')
    if isinstance(value,(int,float)) and not isinstance(value,bool):
        assert value>=schema.get('minimum',float('-inf')),path+' minimum'
        assert value<=schema.get('maximum',float('inf')),path+' maximum'

spec=(BASE/'AIGO_FUNCTIONAL_SPEC.md').read_text()
api=json.loads((BASE/'openapi.json').read_text())
assert api['openapi']=='3.1.0'
walk_refs(api,api)
ids=[]
for path,methods in api['paths'].items():
    for method,operation in methods.items():
        assert method in ['get','post','patch','delete','put','options','head']
        assert operation.get('responses'),path+' missing responses'
        ids.append(operation['operationId'])
        actual={parameter['name'] for parameter in operation.get('parameters',[]) if parameter.get('in')=='path'}
        assert actual==set(re.findall(r'{(\w+)}',path)),path+' parameter mismatch'
assert len(ids)==len(set(ids)),'Duplicate operation IDs'
requirements=set(re.findall(r'\*\*([A-Z]+\d{2}):\*\*',spec))|set(re.findall(r'\| (INT\d{2}) \|',spec))
feature=(BASE/'acceptance-tests.feature').read_text()
tags=set(re.findall(r'@([A-Z]+\d{2})',feature))
assert all(tag in requirements or re.fullmatch(r'AT\d{2}',tag) for tag in tags),'Undefined requirement tag'
assert len(re.findall(r'^  Scenario:',feature,re.M))==28
assert set(re.findall(r'\| (AT\d{2}) \|',spec))=={tag for tag in tags if re.fullmatch(r'AT\d{2}',tag)}
mcp=json.loads((BASE/'mcp-tools.json').read_text())
assert len(mcp['tools'])==7
sampleInputs={'search_registry':{'query':'Claims','filters':{'lifecycle':['LIVE']}},'get_ai_record':{'aiId':'AI-042'},'get_evidence':{'aiId':'AI-042','limit':25},'get_portfolio_summary':{'filters':{'includeRetired':False}},'get_costs':{'period':'2026-10'},'get_deployments':{'aiId':'AI-042'},'get_attention_items':{'severity':'WARNING'}}
for tool in mcp['tools']:
    for schema in [tool['inputSchema'],tool['outputSchema']]:walk_refs(schema,schema)
    validate(sampleInputs[tool['name']],tool['inputSchema'],tool['inputSchema'])
    assert tool['annotations']['readOnlyHint'] is True
fixture=json.loads((BASE/'acceptance-fixtures.json').read_text())
for entry in fixture['entries']:
    validate(entry,api['components']['schemas']['Entry'],api)
    if entry['governance']['classification'] not in ['UNASSESSED','UNDER_REVIEW']:
        assert entry['governance'].get('classificationRationale')
assert len({entry['aiId'] for entry in fixture['entries']})==5
cost=fixture['costFixture'];rows=cost['rows'];expected=cost['expected']
assert sum(Decimal(row['amount']) for row in rows)==Decimal(expected['total'])
for label in ['DIRECT','SHARED','UNMAPPED']:
    assert sum(Decimal(row['amount']) for row in rows if row['attribution']==label)==Decimal(expected[label.lower()])
for aid,total in expected['byAiId'].items():assert sum(Decimal(row['amount']) for row in rows if row['aiId']==aid)==Decimal(total)
assert sum(Decimal(row['amount']) for row in rows if row['aiId'])==Decimal(expected['filteredActiveAllocatedTotal'])
assert sum(Decimal(x) for x in fixture['roundingCase']['sharesPercent'].values())==Decimal(100)
with (BASE/'sample-sharepoint-registry.csv').open(newline='') as file:csvrows=list(csv.DictReader(file))
assert len(csvrows)==5
profile=json.loads((BASE/'sample-import-profile.json').read_text())
assert set(profile['columnMapping'].values())<=set(csvrows[0])
for row in csvrows:
    for target,values in profile['valueMappings'].items():assert row[profile['columnMapping'][target]] in values
assert spec.count('```')%2==0,'Unbalanced code fences'
assert not re.search(r'\b(TODO|TBD|FIXME)\b',spec.replace('TODO/IN_PROGRESS/DONE/UNKNOWN','')),'Unresolved authoring placeholder'
print(json.dumps({'result':'passed','spec_words':len(spec.split()),'requirements':len(requirements),'api_paths':len(api['paths']),'api_operations':len(ids),'api_schemas':len(api['components']['schemas']),'mcp_tools':len(mcp['tools']),'acceptance_scenarios':28,'fixture_entries':len(fixture['entries']),'financial_reconciliation':'exact_decimal_passed'},indent=2))
