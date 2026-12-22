// The Screeps runtime provides console.log but its type definitions do not.
declare const console: {
  log(...args: unknown[]): void;
};
