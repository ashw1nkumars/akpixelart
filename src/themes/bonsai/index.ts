import type { Theme } from "../theme.js";
import { sceneFromActivity } from "./mapping.js";
import { renderAnimation } from "./scene.js";

export const bonsai: Theme = {
  name: "bonsai",
  description: "A potted bonsai that grows with your year, with tree spirits for your streaks.",
  render: (activity) => renderAnimation(sceneFromActivity(activity)),
};
