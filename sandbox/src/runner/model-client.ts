/*
 * Auxilium Nanotech / SubQ Savant - AuxFlue sandbox.*
 * Minimal OpenAI-compatible client for the local model (KoboldCpp /v1),
 * with native tool calling.
 */
export interface ChatMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string;
  tool_calls?: any[];
  tool_call_id?: string;
}
export interface ToolDef { type: 'function'; function: { name: string; description: string; parameters: any } }
export interface ToolCall { id: string; name: string; args: any }
export interface ChatResult { content: string; toolCalls: ToolCall[]; rawToolCalls: any[] }

export class ModelClient {
  private url: string;
  private password: string;
  private model: string;
  private reasoning: string;

  constructor(url: string, password: string, model: string, reasoning = 'high') {
    this.url = url.replace(/\/$/, '');
    this.password = password;
    this.model = model;
    this.reasoning = reasoning;
  }

  async chat(messages: ChatMessage[], tools?: ToolDef[], maxTokens = 1200): Promise<ChatResult> {
    const body: any = {
      model: this.model, messages, max_tokens: maxTokens, temperature: 0.2,
      chat_template_kwargs: { reasoning_strength: this.reasoning },
    };
    if (tools?.length) body.tools = tools;
    const res = await fetch(this.url + '/v1/chat/completions', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: 'Bearer ' + this.password },
      body: JSON.stringify(body),
    });
    if (!res.ok) throw new Error('model HTTP ' + res.status + ': ' + (await res.text()).slice(0, 200));
    const j: any = await res.json();
    const msg = j.choices?.[0]?.message ?? {};
    const raw = msg.tool_calls ?? [];
    const toolCalls: ToolCall[] = raw.map((tc: any) => {
      let args: any = {};
      try { args = JSON.parse(tc.function?.arguments ?? '{}'); } catch {}
      return { id: tc.id, name: tc.function?.name, args };
    });
    return { content: msg.content ?? '', toolCalls, rawToolCalls: raw };
  }
}
