/**
 * Switches for parts of the app that are built but not shown right now.
 * Turning one off only hides its entry points: code, routes and saved data stay,
 * so setting it back to true brings the feature back as it was.
 */
export const features: { exams: boolean; launchIntro: boolean } = {
  /** Exams (multiple-choice and written). Hidden for now: the app is for constant review. */
  exams: false,
  /** Animated logo when the app starts (src/features/intro). Off: the native splash just hides. */
  launchIntro: true,
};
