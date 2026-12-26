import type { PoseLandmarker } from "@mediapipe/tasks-vision";
import type { PoseFrame } from "./types";

export async function loadLandmarker(delegate: "GPU" | "CPU", worker: boolean) {
  const { FilesetResolver, PoseLandmarker } = await import("@mediapipe/tasks-vision");
  const files = await FilesetResolver.forVisionTasks("/mediapipe", worker);
  return PoseLandmarker.createFromOptions(files, {
    baseOptions: { modelAssetPath: "/models/pose_lite_v1.task", delegate },
    runningMode: "VIDEO",
    numPoses: 1,
    minPoseDetectionConfidence: 0.6,
    minPosePresenceConfidence: 0.6,
    minTrackingConfidence: 0.6,
    outputSegmentationMasks: false,
  });
}

export function detect(
  model: PoseLandmarker,
  input: ImageBitmap | HTMLVideoElement,
  at: number,
): PoseFrame {
  const points = model.detectForVideo(input, at).landmarks[0] ?? [];
  return {
    at,
    width: "videoWidth" in input ? input.videoWidth : input.width,
    height: "videoHeight" in input ? input.videoHeight : input.height,
    points: points.map(({ x, y, visibility, presence }, i) =>
      i < 11 ? undefined : { x, y, visibility, presence },
    ),
  };
}
