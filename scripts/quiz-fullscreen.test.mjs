import test from "node:test";
import assert from "node:assert/strict";
import { enterQuizFullscreen, leaveQuizFullscreen } from "../src/lib/quiz-fullscreen.ts";

test("quiz start requests native fullscreen with hidden browser navigation", async () => {
  let options;
  const doc = {
    fullscreenElement: null,
    documentElement: {
      requestFullscreen: async (value) => {
        options = value;
      },
    },
  };
  assert.equal(await enterQuizFullscreen(doc), true);
  assert.deepEqual(options, { navigationUI: "hide" });
});

test("unavailable or rejected fullscreen falls back without preventing quiz start", async () => {
  for (const documentElement of [
    {},
    {
      requestFullscreen: async () => {
        throw new Error("Fullscreen denied");
      },
    },
  ])
    assert.equal(await enterQuizFullscreen({ fullscreenElement: null, documentElement }), false);
});

test("an existing fullscreen session is not requested again", async () => {
  assert.equal(
    await enterQuizFullscreen({
      fullscreenElement: {},
      documentElement: {
        requestFullscreen: () => {
          throw new Error("Unexpected request");
        },
      },
    }),
    false,
  );
});

test("leaving the quiz exits native fullscreen and tolerates browser exit errors", async () => {
  let exits = 0;
  await leaveQuizFullscreen({
    fullscreenElement: null,
    exitFullscreen: async () => {
      exits++;
    },
  });
  assert.equal(exits, 0);
  await leaveQuizFullscreen({
    fullscreenElement: {},
    exitFullscreen: async () => {
      exits++;
    },
  });
  assert.equal(exits, 1);
  await leaveQuizFullscreen({
    fullscreenElement: {},
    exitFullscreen: async () => {
      throw new Error("Already exited");
    },
  });
});
