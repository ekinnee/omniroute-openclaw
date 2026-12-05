import { configDefaults, defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // A linked git worktree under `.worktrees/` holds a full copy of the suite.
    // Those tests belong to runs started inside that worktree, not this one.
    exclude: [...configDefaults.exclude, "**/.worktrees/**"],
  },
});
