export type ViewInstance = {
  element: HTMLElement;
  destroy?: () => void;
  guard?: () => boolean | Promise<boolean>;
  handleKey?: (key: string, event: KeyboardEvent) => boolean;
};
