import { ScreenCube } from "../src/ScreenCube";

export default function ScreenCubeDemo() {
  return (
    <div style={{ width: "100%", height: "100dvh", background: "#101113", display: "grid", placeItems: "center" }}>
      <div style={{ width: "min(92vw, 92dvh)", aspectRatio: "1" }}>
        <ScreenCube />
      </div>
    </div>
  );
}
