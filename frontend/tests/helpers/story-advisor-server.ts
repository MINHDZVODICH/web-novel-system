import http from 'http';
import { AddressInfo } from 'net';

export type MockStoryAdvisorServer = {
  url: string;
  close: () => Promise<void>;
  counts: {
    sessions: number;
    prompts: number;
    interrupts: number;
    deletes: number;
  };
  sessions: string[];
  prompts: { sessionID: string; text: string; model?: unknown }[];
  emitEvent: (type: string, data: unknown) => void;
  configureResponses: (config: {
    intentResponse?: Record<string, unknown>;
    recommendationNDJSON?: string;
    shouldFailStream?: boolean;
    wrongModel?: boolean;
    hold?: boolean;
    invalidIntent?: boolean;
    transcriptFault?: 'missing' | 'unfinished' | 'changed' | 'wrong-id';
    transcriptStage?: number;
  }) => void;
};

export async function createMockOpenCodeServer(): Promise<MockStoryAdvisorServer> {
  const counts = {
    sessions: 0,
    prompts: 0,
    interrupts: 0,
    deletes: 0,
  };
  const sessions: string[] = [];
  const prompts: { sessionID: string; text: string; model?: unknown }[] = [];
  const sseClients: http.ServerResponse[] = [];

  let config: {
    intentResponse: Record<string, unknown>;
    recommendationNDJSON: string;
    shouldFailStream: boolean;
    wrongModel: boolean;
    hold?: boolean;
    invalidIntent?: boolean;
    transcriptFault?: 'missing' | 'unfinished' | 'changed' | 'wrong-id';
    transcriptStage?: number;
  } = {
    intentResponse: {
      action: 'search',
      language: 'vi',
      filterPatch: { set: { genres: ['fantasy'] } },
      unresolved: [],
    },
    recommendationNDJSON:
      '{"type":"message","text":"Dưới đây là một số gợi ý phù hợp:"}\n' +
      '{"type":"recommendation","bookKey":"novel:a-knight-who-eternally-regresses","evidence":[{"field":"genres","value":"fantasy"}]}\n' +
      '{"type":"followup","text":"Bạn có muốn tìm truyện đã hoàn thành không?"}\n',
    shouldFailStream: false,
    wrongModel: false,
  };

  function emitEvent(type: string, data: unknown) {
    const payload = `data: ${JSON.stringify({ type, data })}\r\n\r\n`;
    for (const client of sseClients) {
      if (!client.writableEnded) {
        client.write(payload);
      }
    }
  }

  const server = http.createServer((req, res) => {
    const parsedUrl = new URL(req.url || '/', 'http://127.0.0.1');
    const path = parsedUrl.pathname;
    const method = req.method || 'GET';

    // CORS & JSON headers
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', '*');

    if (method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }

    // 1. SSE event stream: /api/event
    if (path === '/api/event' && method === 'GET') {
      res.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        Connection: 'keep-alive',
      });
      res.write(': ping\r\n\r\n');
      res.write(`data: ${JSON.stringify({ type: 'server.connected', data: {} })}\r\n\r\n`);
      sseClients.push(res);

      req.on('close', () => {
        const idx = sseClients.indexOf(res);
        if (idx !== -1) sseClients.splice(idx, 1);
      });
      return;
    }

    // Read body helper
    let bodyData = '';
    req.on('data', (chunk) => {
      bodyData += chunk;
    });
    req.on('end', () => {
      let body: any = {};
      try {
        if (bodyData) body = JSON.parse(bodyData);
      } catch {
        // ignore
      }

      // 2. Session creation: POST /api/session
      if (path === '/api/session' && method === 'POST') {
        counts.sessions++;
        const sessionID = `ses_advisor_${counts.sessions}`;
        sessions.push(sessionID);

        // Verify isolation requirements
        if (body.location?.directory !== '/workspace' || !Array.isArray(body.permissions)) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'Session isolation rules violated' }));
          return;
        }

        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ data: { id: sessionID } }));
        return;
      }

      // 3. Prompt submission: POST /api/session/:sessionID/prompt
      const promptMatch = path.match(/^\/api\/session\/([^/]+)\/prompt$/);
      if (promptMatch && method === 'POST') {
        const sessionID = promptMatch[1];
        counts.prompts++;
        prompts.push({ sessionID, text: body.text, model: body.model });

        const promptCountForSession = prompts.filter((p) => p.sessionID === sessionID).length;

        if(config.hold){res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify({data:{id:'pending'}}));return;}
        // If shouldFailStream is set on prompt 2
        if (config.shouldFailStream && promptCountForSession >= 2) {
          setTimeout(() => {
            emitEvent('session.execution.failed', { sessionID, error: 'Simulated stream error' });
          }, 20);
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ data: { id: `msg_${promptCountForSession}` } }));
          return;
        }

        // Emit corresponding response
        if (/intent analyzer|Analyze a story-library request/.test(body.text)) {
          // Stage 1: Intent
          const intentJsonStr = config.invalidIntent ? 'invalid JSON' : JSON.stringify(config.intentResponse);
          setTimeout(() => {
            emitEvent('session.text.delta', {
              sessionID,
              assistantMessageID: 'msg_intent',
              ordinal: 0,
              delta: intentJsonStr,
            });
            emitEvent('session.text.ended', {
              sessionID,
              assistantMessageID: 'msg_intent',
              ordinal: 0,
              text: intentJsonStr,
            });
            emitEvent('session.execution.succeeded', { sessionID });
          }, 30);
        } else {
          // Stage 2: Recommendations
          const text = config.recommendationNDJSON;
          setTimeout(() => {
            // Split delta into chunks to test stream decoding
            const mid = Math.floor(text.length / 2);
            emitEvent('session.text.delta', {
              sessionID,
              assistantMessageID: 'msg_rec',
              ordinal: 0,
              delta: text.slice(0, mid),
            });
            emitEvent('session.text.delta', {
              sessionID,
              assistantMessageID: 'msg_rec',
              ordinal: 0,
              delta: text.slice(mid),
            });
            emitEvent('session.text.ended', {
              sessionID,
              assistantMessageID: 'msg_rec',
              ordinal: 0,
              text,
            });
            emitEvent('session.execution.succeeded', { sessionID });
          }, 40);
        }

        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ data: { id: `msg_user_${promptCountForSession}` } }));
        return;
      }

      // 4. Session message transcript: GET /api/session/:sessionID/message
      const messageMatch = path.match(/^\/api\/session\/([^/]+)\/message$/);
      if (messageMatch && method === 'GET') {
        const sessionID = messageMatch[1];
        const promptCountForSession = prompts.filter((p) => p.sessionID === sessionID).length;
        const isIntent=/intent analyzer|Analyze a story-library request/.test(prompts.filter(p=>p.sessionID===sessionID).at(-1)?.text||'');
        const text = isIntent ? (config.invalidIntent?'invalid JSON':JSON.stringify(config.intentResponse)) : config.recommendationNDJSON;
        const model = config.wrongModel
          ? { providerID: 'unknown', id: 'wrong-model', variant: 'none' }
          : { providerID: 'openai', id: 'gpt-6-luna', variant: 'none' };

        if(config.transcriptFault==='missing'&&promptCountForSession===(config.transcriptStage||1)){res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify({data:[]}));return;}
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            data: [
              {
                id: config.transcriptFault==='wrong-id'&&promptCountForSession===(config.transcriptStage||1)?'wrong-id':isIntent?'msg_intent':'msg_rec',
                type: 'assistant',
                time: { completed: config.transcriptFault==='unfinished'&&promptCountForSession===(config.transcriptStage||1)?undefined:Date.now() },
                finish: 'stop',
                model,
                content: [{ type: 'text', text: config.transcriptFault==='changed'&&promptCountForSession===(config.transcriptStage||1)?'changed':text }],
              },
            ],
          })
        );
        return;
      }

      // 5. Interrupt session: POST /api/session/:sessionID/interrupt
      const interruptMatch = path.match(/^\/api\/session\/([^/]+)\/interrupt$/);
      if (interruptMatch && method === 'POST') {
        counts.interrupts++;
        res.writeHead(204);
        res.end();
        return;
      }

      // 6. Delete session: DELETE /api/session/:sessionID
      const deleteMatch = path.match(/^\/api\/session\/([^/]+)$/);
      if (deleteMatch && method === 'DELETE') {
        counts.deletes++;
        res.writeHead(204);
        res.end();
        return;
      }

      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Not found' }));
    });
  });

  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve());
  });

  const port = (server.address() as AddressInfo).port;
  const url = `http://127.0.0.1:${port}`;

  return {
    url,
    counts,
    sessions,
    prompts,
    emitEvent,
    configureResponses(newConfig) {
      config = { ...config, ...newConfig };
    },
    close: async () => {
      for (const client of sseClients) {
        client.end();
      }
      await new Promise<void>((resolve) => {
        server.close(() => resolve());
        server.closeAllConnections();
      });
    },
  };
}
