// Placeholder entry point. It proves the build and deploy path and does
// nothing else: no spawning, no creep orders. Do not activate this build
// on a live room. The kernel replaces it.
export const loop = (): void => {
  if (Game.time % 100 === 0) {
    console.log(`[screeps-colony] placeholder build alive at tick ${Game.time}`);
  }
};
