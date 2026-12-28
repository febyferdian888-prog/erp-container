export interface AskOptions {
  title: string;
  text?: string;
  confirm?: string;
  tone?: "default" | "danger";
  /** Adds a text box; the promise then resolves to what was typed. */
  input?: { label: string; placeholder?: string; optional?: boolean };
}

export interface AskRequest extends AskOptions {
  resolve: (value: string | null) => void;
}

let show: ((request: AskRequest) => void) | null = null;

export function connectDialog(handler: ((request: AskRequest) => void) | null) {
  show = handler;
}

const open = (options: AskOptions) =>
  new Promise<string | null>((resolve) => {
    if (show) show({ ...options, resolve });
    else resolve(null);
  });

/** Yes/no question. Resolves to true only when the user confirms. */
export const ask = async (options: Omit<AskOptions, "input">) => (await open(options)) !== null;

/** Question that needs a written reason. Resolves to null when cancelled. */
export const askText = (options: AskOptions & { input: NonNullable<AskOptions["input"]> }) => open(options);
