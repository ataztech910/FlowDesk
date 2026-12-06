import subprocess,json
from pathlib import Path
out=Path(__file__).parent/'outputs'
commands=[]
def run(name,args,check=True):
 commands.append({'name':name,'args':args})
 with (out/(name+'.stdout.txt')).open('wb') as stdout,(out/(name+'.stderr.txt')).open('wb') as stderr:r=subprocess.run(args,stdout=stdout,stderr=stderr)
 (out/(name+'.exit.txt')).write_text(str(r.returncode)+'\n')
 if check and r.returncode:raise RuntimeError(name+' failed with '+str(r.returncode))
 return (out/(name+'.stdout.txt')).read_text().strip()
cid=None
try:
 args=['docker','run','--detach','--cpus=1','--memory=512m','--publish','127.0.0.1::8080','--env','PORT=8080','--env','FLOWDESK_WORKSPACE_ID=portability-smoke','--env','FLOWDESK_READER_KEY=test-reader-'+'R'*48,'--env','FLOWDESK_OPERATOR_KEY=test-operator-'+'O'*48,'flowdesk-ch18-container-defaults:local']
 cid=run('docker-run',args)
 defaults_code="console.log(JSON.stringify({HOST:process.env.HOST,AGENT_RUNTIME:process.env.AGENT_RUNTIME,PORT:process.env.PORT}))"
 defaults=json.loads(run('docker-defaults',['docker','exec',cid,'node','-e',defaults_code]));assert defaults=={'HOST':'0.0.0.0','AGENT_RUNTIME':'api-key','PORT':'8080'},defaults
 assert not any('HOST=' in arg or 'AGENT_RUNTIME=' in arg for arg in args)
 ports=json.loads(run('docker-ports',['docker','inspect','--format','{{json .NetworkSettings.Ports}}',cid]));port=ports['8080/tcp'][0]['HostPort'];origin='http://127.0.0.1:'+port
 health=run('curl-healthz',['curl','--silent','--show-error','--retry','10','--retry-connrefused','--retry-all-errors','--retry-delay','1','--include',origin+'/healthz']);assert '200 OK' in health and json.loads(health.split('\n\n',1)[1])=={'status':'ok'},health
 protected=run('curl-protected',['curl','--silent','--show-error','--include',origin+'/api/workflow-library']);assert '401 Unauthorized' in protected
 uid=run('docker-user',['docker','exec',cid,'id','-u']);assert uid!='0'
 run('docker-logs',['docker','logs',cid]);run('docker-stop',['docker','stop','--time','8',cid]);exit_code=run('docker-container-exit',['docker','inspect','--format','{{.State.ExitCode}}',cid]);assert exit_code=='0'
 image=run('docker-image-id',['docker','image','inspect','--format','{{.Id}}','flowdesk-ch18-container-defaults:local'])
 (out/'container-observation.json').write_text(json.dumps({'status':'passed','image':image,'origin':origin,'containerPort':8080,'hostBinding':defaults['HOST'],'agentRuntime':defaults['AGENT_RUNTIME'],'hostOverridePassed':False,'runtimeOverridePassed':False,'processUid':uid,'healthStatus':200,'unauthenticatedApiStatus':401,'shutdownExit':int(exit_code),'accessValues':'explicit non-secret test fixtures','providerInvoked':False},indent=2)+'\n')
 print('Container health 200; protected API 401; uid '+uid+'; SIGTERM exit '+exit_code)
finally:
 if cid:run('docker-final-logs',['docker','logs',cid],check=False)
 if cid:run('docker-remove',['docker','rm','--force',cid],check=False)
 (out/'docker-smoke.commands.json').write_text(json.dumps(commands,indent=2)+'\n')
