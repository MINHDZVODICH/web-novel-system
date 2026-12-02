import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {startPairingHelper} from './opencode-pair-helper.mjs';
let helper;
try{helper=await startPairingHelper();}catch(error){console.warn('Pairing helper unavailable: '+error.message);}
const mode=process.argv[2]==='start'?['start']:['dev','--webpack'];
const child=spawn(process.execPath,[fileURLToPath(new URL('../node_modules/next/dist/bin/next',import.meta.url)),...mode,'--hostname','127.0.0.1','--port','3001'],{stdio:'inherit',windowsHide:true});
function stop(){helper?.close();child.kill();}
process.on('SIGINT',stop);process.on('SIGTERM',stop);
child.on('exit',code=>{helper?.close();process.exitCode=code||0;});
child.on('error',error=>{console.error(error.message);helper?.close();process.exitCode=1;});
