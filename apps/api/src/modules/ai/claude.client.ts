import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Anthropic from '@anthropic-ai/sdk';

export interface CompletionResult {
  json: Record<string, unknown> | null;
  text: string;
  inputTokens: number;
  outputTokens: number;
  model: string;
}

/**
 * Thin wrapper over the Claude API. Returns null when no API key is configured so callers
 * fall back to the deterministic rule engine — the product stays fully usable offline.
 */
@Injectable()
export class ClaudeClient {
  private readonly logger = new Logger(ClaudeClient.name);
  private readonly client?: Anthropic;
  private readonly model: string;

  constructor(config: ConfigService) {
    const apiKey = config.get<string>('anthropic.apiKey');
    this.model = config.get<string>('anthropic.model') ?? 'claude-sonnet-4-20250514';
    if (apiKey) {
      this.client = new Anthropic({ apiKey });
    } else {
      this.logger.warn('ANTHROPIC_API_KEY not set — AI features use the deterministic rule engine');
    }
  }

  get available(): boolean {
    return Boolean(this.client);
  }

  async complete(
    systemPrompt: string,
    userPrompt: string,
    maxTokens = 1500,
  ): Promise<CompletionResult | null> {
    if (!this.client) {
      return null;
    }
    try {
      const response = await this.client.messages.create({
        model: this.model,
        max_tokens: maxTokens,
        system: systemPrompt,
        messages: [{ role: 'user', content: userPrompt }],
      });
      const text = response.content
        .map((block) => ('text' in block ? block.text : ''))
        .join('\n')
        .trim();
      return {
        json: this.parseJson(text),
        text,
        inputTokens: response.usage.input_tokens,
        outputTokens: response.usage.output_tokens,
        model: this.model,
      };
    } catch (error) {
      this.logger.error('Claude request failed — falling back to rule engine', error as Error);
      return null;
    }
  }

  private parseJson(text: string): Record<string, unknown> | null {
    const start = text.indexOf('{');
    const end = text.lastIndexOf('}');
    if (start === -1 || end <= start) {
      return null;
    }
    try {
      return JSON.parse(text.slice(start, end + 1)) as Record<string, unknown>;
    } catch {
      return null;
    }
  }
}
