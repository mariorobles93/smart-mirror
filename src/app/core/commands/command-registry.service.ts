import { DestroyRef, Injectable, inject, signal } from '@angular/core';
import type { IntentName, VoiceIntent } from '@contracts/models';
import type { CommandName, CommandResult } from '@contracts/remote';
import type { CommandRegistry } from '@contracts/services';

export type CommandArgs = Record<string, unknown>;
export type CommandHandler = (args: CommandArgs) => Promise<CommandResult>;

export interface RegisterOptions {
  /** Replace a handler already registered for the command instead of throwing. */
  replace?: boolean;
}

export interface CommandFailure {
  /** The command, or for an intent with no command, the intent name. */
  target: CommandName | IntentName;
  reason: 'not-supported' | 'error' | 'timeout';
  message: string;
}

/** A handler that has not settled after this long (ms) is reported as a timeout. */
export const COMMAND_TIMEOUT_MS = 8000;

export const SPOKEN_NOT_SUPPORTED = "Sorry, I can't do that yet.";
export const SPOKEN_ERROR = 'Sorry, something went wrong. Please try again.';
export const SPOKEN_TIMEOUT = 'Sorry, that is taking too long. Please try again.';

/**
 * Which command an intent runs. Slots are passed through as the command's args. Intents whose
 * command depends on the slots (media, home) are added by V-03b / V-03c.
 */
export const INTENT_COMMANDS: Partial<Record<IntentName, CommandName>> = {
  GET_WEATHER: 'weather.show',
  READ_NEWS: 'news.read',
};

/**
 * Routes commands (from voice or the phone) to the feature that handles them (V-04). One handler
 * per command; a duplicate registration throws unless `replace` is set. `dispatch` never rejects:
 * a missing handler, a thrown error or a timeout all come back as `ok: false` with a friendly
 * `spoken` message.
 */
@Injectable({ providedIn: 'root' })
export class CommandRegistryService implements CommandRegistry {
  readonly #handlers = new Map<CommandName, CommandHandler>();
  readonly #lastFailure = signal<CommandFailure | null>(null);
  /** The most recent failed dispatch, for diagnostics. */
  readonly lastFailure = this.#lastFailure.asReadonly();
  timeoutMs = COMMAND_TIMEOUT_MS;

  /** Registers `handler` for `cmd` and returns a function that unregisters it. */
  register(cmd: CommandName, handler: CommandHandler, options: RegisterOptions = {}): () => void {
    if (this.#handlers.has(cmd) && !options.replace) {
      throw new Error(`A handler for "${cmd}" is already registered`);
    }
    this.#handlers.set(cmd, handler);
    return () => this.unregister(cmd, handler);
  }

  /** Removes the handler for `cmd`; with `handler` given, only if it is still the registered one. */
  unregister(cmd: CommandName, handler?: CommandHandler): void {
    if (!handler || this.#handlers.get(cmd) === handler) this.#handlers.delete(cmd);
  }

  has(cmd: CommandName): boolean {
    return this.#handlers.has(cmd);
  }

  async dispatch(cmd: CommandName, args: CommandArgs = {}): Promise<CommandResult> {
    const handler = this.#handlers.get(cmd);
    if (!handler) return this.#fail(cmd, 'not-supported', `No handler for "${cmd}"`);

    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<'timeout'>((resolve) => {
      timer = setTimeout(() => resolve('timeout'), this.timeoutMs);
    });
    try {
      const outcome = await Promise.race([Promise.resolve().then(() => handler(args)), timeout]);
      if (outcome === 'timeout') {
        return this.#fail(cmd, 'timeout', `"${cmd}" timed out after ${this.timeoutMs} ms`);
      }
      return outcome;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return this.#fail(cmd, 'error', message);
    } finally {
      clearTimeout(timer);
    }
  }

  /** Runs the command mapped to a parsed voice intent, with the intent's slots as args. */
  dispatchIntent(intent: VoiceIntent): Promise<CommandResult> {
    const cmd = INTENT_COMMANDS[intent.name];
    if (!cmd) {
      return Promise.resolve(
        this.#fail(intent.name, 'not-supported', `No command for intent ${intent.name}`),
      );
    }
    return this.dispatch(cmd, { ...intent.slots });
  }

  #fail(
    target: CommandFailure['target'],
    reason: CommandFailure['reason'],
    message: string,
  ): CommandResult {
    this.#lastFailure.set({ target, reason, message });
    const spoken =
      reason === 'not-supported'
        ? SPOKEN_NOT_SUPPORTED
        : reason === 'timeout'
          ? SPOKEN_TIMEOUT
          : SPOKEN_ERROR;
    return { ok: false, message: reason, spoken };
  }
}

/**
 * Registers a handler for as long as the calling component or service lives. Call it in an
 * injection context (a constructor or field initialiser); it unregisters on destroy.
 */
export function registerCommand(
  cmd: CommandName,
  handler: CommandHandler,
  options?: RegisterOptions,
): void {
  const unregister = inject(CommandRegistryService).register(cmd, handler, options);
  inject(DestroyRef).onDestroy(unregister);
}
