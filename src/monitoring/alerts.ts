import type { AppConfig } from '../config/env.js';
import type { Logger } from './logger.js';
import { errorMessage } from '../utils/errors.js';

export class Alerter {
  constructor(
    private readonly config: AppConfig,
    private readonly logger: Logger,
  ) {}

  async send(message: string): Promise<void> {
    this.logger.info({ alert: message }, 'alert');
    if (!this.config.telegramBotToken || !this.config.telegramChatId) return;

    try {
      const url = `https://api.telegram.org/bot${this.config.telegramBotToken}/sendMessage`;
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: this.config.telegramChatId,
          text: message,
          disable_web_page_preview: true,
        }),
      });
      if (!response.ok) {
        this.logger.warn({ status: response.status }, 'telegram alert failed');
      }
    } catch (error) {
      this.logger.warn({ err: errorMessage(error) }, 'telegram alert error');
    }
  }
}
