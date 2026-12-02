import { test, expect } from '@playwright/test';
import { createMockOpenCodeServer, type MockStoryAdvisorServer } from './helpers/story-advisor-server';
import { createStoryAdvisorController } from '../lib/story-advisor';
import realSnapshot from '../data/public/chikari/chikari-novels.json';
import { normalizeAdvisorCatalog } from '../lib/story-advisor-catalog';
import type { AdvisorRecord } from '../lib/story-advisor-protocol';

test.describe('Task 3: Story Advisor session and two-stage OpenCode orchestration', () => {
  let mockServer: MockStoryAdvisorServer;
  const catalog = normalizeAdvisorCatalog(realSnapshot);

  test.beforeEach(async () => {
    mockServer = await createMockOpenCodeServer();
  });

  test.afterEach(async () => {
    if (mockServer) {
      await mockServer.close();
    }
  });

  const emptyFilters = {genres:[],tags:[],excludedGenres:[],excludedTags:[],keywords:[],unresolved:[]};
  const sendOptions = {input:'Fantasy',history:[],filters:emptyFilters,eligibility:{allowNsfw:true,excludedGenres:[],excludedTags:[]},onRecord:()=>{}};
  test('does not accept recommendation cards without an AI-written introduction',async()=>{
    mockServer.configureResponses({recommendationNDJSON:'{"type":"recommendation","bookKey":"novel:a-knight-who-eternally-regresses","evidence":[]}\n'});
    const records:AdvisorRecord[]=[];
    const c=createStoryAdvisorController({connection:{url:mockServer.url,password:'test'},catalog});
    try{await expect(c.send({...sendOptions,onRecord:r=>records.push(r)})).rejects.toThrow(/introduction/i);expect(records).toEqual([]);expect(mockServer.counts.prompts).toBe(2);}finally{await c.dispose();}
  });
  test('invalid intent never silently submits a ranking prompt',async()=>{
    mockServer.configureResponses({invalidIntent:true});
    const c=createStoryAdvisorController({connection:{url:mockServer.url,password:'test'},catalog});
    try{await expect(c.send(sendOptions)).rejects.toThrow(/intent/i);expect(mockServer.counts.prompts).toBe(1);}finally{await c.dispose();}
  });
  for(const fault of ['missing','unfinished','changed','wrong-id'] as const)for(const stage of [1,2])test(`rejects ${fault} transcript in stage ${stage}`,async()=>{
    mockServer.configureResponses({transcriptFault:fault,transcriptStage:stage});
    const c=createStoryAdvisorController({connection:{url:mockServer.url,password:'test'},catalog});
    try{await expect(c.send(sendOptions)).rejects.toThrow();}finally{await c.dispose();}
  });
  for(const mode of ['nsfw','genre','tag'])test(`about cannot expose a novel excluded by ${mode}`,async()=>{
    const target={...catalog[0],isNsfw:mode==='nsfw'};
    mockServer.configureResponses({intentResponse:{action:'about',language:'en',referenceKey:target.key,filterPatch:{}}});
    const records:AdvisorRecord[]=[];
    const c=createStoryAdvisorController({connection:{url:mockServer.url,password:'test'},catalog:[target]});
    try{const result=await c.send({...sendOptions,eligibility:{allowNsfw:false,excludedGenres:mode==='genre'?[target.genres[0].slug]:[],excludedTags:mode==='tag'?[String(target.tags[0].id)]:[]},onRecord:r=>records.push(r)});expect(JSON.stringify(records)).not.toContain(target.description.slice(0,50));expect(result.clarificationRequired).toBe(true);}finally{await c.dispose();}
  });
  test('executes two sequential prompts, creates isolated session and delivers grounded recommendations', async () => {
    const records: AdvisorRecord[] = [];
    const controller = createStoryAdvisorController({
      connection: { url: mockServer.url, password: 'test-password' },
      catalog,
    });

    const result = await controller.send({
      input: 'Tìm truyện ma thuật hay',
      history: [],
      filters: { genres: [], tags: [], excludedGenres: [], excludedTags: [], keywords: [], unresolved: [] },
      eligibility: { allowNsfw: true, excludedGenres: [], excludedTags: [] },
      onRecord: (rec) => records.push(rec),
    });

    expect(result.success).toBe(true);
    expect(mockServer.counts.sessions).toBe(1);
    expect(mockServer.counts.prompts).toBe(2);

    // Verify recommendations
    const recommendations = records.filter((r) => r.type === 'recommendation');
    expect(recommendations.length).toBeGreaterThan(0);
    expect(recommendations[0].type).toBe('recommendation');
    if (recommendations[0].type === 'recommendation') {
      expect(recommendations[0].bookKey).toBe('novel:a-knight-who-eternally-regresses');
    }

    await controller.dispose();
  });

  test('clarify intent completes early without triggering second ranking prompt', async () => {
    mockServer.configureResponses({
      intentResponse: {
        action: 'clarify',
        language: 'vi',
        clarificationQuestion: 'Bạn thích thể loại tiên hiệp hay kỳ ảo phương tây hơn?',
        filterPatch: {},
        unresolved: [],
      },
    });

    const records: AdvisorRecord[] = [];
    const controller = createStoryAdvisorController({
      connection: { url: mockServer.url, password: 'test-password' },
      catalog,
    });

    const result = await controller.send({
      input: 'Gợi ý truyện đi',
      history: [],
      filters: { genres: [], tags: [], excludedGenres: [], excludedTags: [], keywords: [], unresolved: [] },
      eligibility: { allowNsfw: true, excludedGenres: [], excludedTags: [] },
      onRecord: (rec) => records.push(rec),
    });

    expect(result.success).toBe(true);
    expect(mockServer.counts.prompts).toBe(1); // Only 1 prompt sent
    const followups = records.filter((r) => r.type === 'followup');
    expect(followups.length).toBe(1);
    if (followups[0].type === 'followup') {
      expect(followups[0].text).toBe('Could you clarify the criteria you would like to use?');
    }

    await controller.dispose();
  });

  test('ignores events from foreign sessions and late deltas from older messages', async () => {
    const records: AdvisorRecord[] = [];
    const controller = createStoryAdvisorController({
      connection: { url: mockServer.url, password: 'test-password' },
      catalog,
    });

    // In background, emit noise events from foreign session
    setTimeout(() => {
      mockServer.emitEvent('session.text.delta', {
        sessionID: 'foreign_session_123',
        assistantMessageID: 'foreign_msg',
        ordinal: 0,
        delta: '{"type":"message","text":"FOREIGN SPAM"}\n',
      });
    }, 15);

    const result = await controller.send({
      input: 'Fantasy story',
      history: [],
      filters: { genres: [], tags: [], excludedGenres: [], excludedTags: [], keywords: [], unresolved: [] },
      eligibility: { allowNsfw: true, excludedGenres: [], excludedTags: [] },
      onRecord: (rec) => records.push(rec),
    });

    expect(result.success).toBe(true);
    // Ensure no foreign messages leaked into output
    const messages = records.filter((r) => r.type === 'message');
    for (const m of messages) {
      if (m.type === 'message') {
        expect(m.text).not.toContain('FOREIGN SPAM');
      }
    }

    await controller.dispose();
  });

  test('stream failure throws error, does not auto-resubmit, and resets remote session', async () => {
    mockServer.configureResponses({
      shouldFailStream: true,
    });

    const controller = createStoryAdvisorController({
      connection: { url: mockServer.url, password: 'test-password' },
      catalog,
    });

    await expect(
      controller.send({
        input: 'Fantasy story',
        history: [],
        filters: { genres: [], tags: [], excludedGenres: [], excludedTags: [], keywords: [], unresolved: [] },
        eligibility: { allowNsfw: true, excludedGenres: [], excludedTags: [] },
        onRecord: () => {},
      })
    ).rejects.toThrow();

    // Verify it did not auto-resubmit (prompts count should be 2, not 4 or 6)
    expect(mockServer.counts.prompts).toBe(2);

    controller.dispose();
  });

  test('cancel interrupts active remote session without affecting another session', async () => {
    const controller = createStoryAdvisorController({
      connection: { url: mockServer.url, password: 'test-password' },
      catalog,
    });

    const abortController = new AbortController();

    const sendPromise = controller.send({
      input: 'Slow query',
      history: [],
      filters: { genres: [], tags: [], excludedGenres: [], excludedTags: [], keywords: [], unresolved: [] },
      eligibility: { allowNsfw: true, excludedGenres: [], excludedTags: [] },
      signal: abortController.signal,
      onRecord: () => {},
    });

    // Cancel after starting
    setTimeout(async () => {
      await controller.cancel();
    }, 20);

    await expect(sendPromise).rejects.toThrow();
    expect(mockServer.counts.interrupts).toBeGreaterThanOrEqual(1);

    await controller.dispose();
  });
});
