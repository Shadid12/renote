import { describe, expect, it } from 'vitest';
import { agentRequestSchema } from '@renote/contracts';
import { parseAnswer, scopeDecision, textOnlyMarkup } from './agent';

describe('text-only agent guardrails', () => {
  it('validates actions and input limits on the server contract', () => {
    expect(agentRequestSchema.safeParse({ prompt: 'Summarize', action: 'summarize' }).success).toBe(true);
    for (const action of ['table', 'component', 'Add comparison table']) {
      expect(agentRequestSchema.safeParse({ prompt: 'Write', action }).success).toBe(false);
    }
    expect(agentRequestSchema.safeParse({ prompt: 'x'.repeat(1001) }).success).toBe(false);
    expect(agentRequestSchema.safeParse({ prompt: 'Write', document: 'x'.repeat(12001) }).success).toBe(false);
    expect(agentRequestSchema.safeParse({ prompt: 'Write', selection: 'x'.repeat(8001) }).success).toBe(false);
    expect(agentRequestSchema.safeParse({ prompt: 'Write', max_tokens: 999999 }).success).toBe(false);
  });

  it('fails closed on classifier output', () => {
    expect(scopeDecision('{"allowed":true}')).toBe(true);
    for (const value of ['{"allowed":false}', 'true', '```json\n{"allowed":true}\n```', '{"allowed":"true"}', '{"allowed":true,"extra":1}']) {
      expect(scopeDecision(value)).toBe(false);
    }
  });

  it('allows only balanced, attribute-free text formatting', () => {
    expect(textOnlyMarkup('<h2>Summary</h2><p>A <strong>good</strong> trip.</p><ul><li>Lisbon</li></ul>')).toBe(true);
    for (const html of ['<script>alert(1)</script>', '<img src="x">', '<p onclick="x">hello</p>', '<table><tr><td>x</td></tr></table>', '<pre>code</pre>', '<a href="https://example.com">x</a>', '<p><strong>x</p></strong>', '<!-- comment -->', '<iframe/>', '&lt;script&gt;']) {
      expect(textOnlyMarkup(html), html).toBe(false);
    }
  });

  it('never falls back to raw unvalidated model output', () => {
    expect(() => parseAnswer('Some unstructured text')).toThrow();
    expect(() => parseAnswer('{"reply":"Done","mode":"replace","content":null}')).toThrow();
    const invalid = parseAnswer(JSON.stringify({ reply: 'Done', mode: 'insert', content: '<table><tr><td>no</td></tr></table>' }));
    expect(invalid.mode).toBe('none');
    expect(invalid.content).toBeNull();
    expect(parseAnswer('{"reply":"Done","mode":"insert","content":"<p>Summary.</p>"}').mode).toBe('insert');
  });
});
