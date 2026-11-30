export function describeAvailability(value: string): string {
  switch (value) {
    case "available":
      return "available: model is ready.";
    case "downloadable":
      return "downloadable: click 'Initialize on-device model' (needs a user click; several minutes).";
    case "downloading":
      return "downloading: wait for it to finish (see chrome://on-device-internals).";
    case "unavailable":
      return "unavailable: device/options unsupported (disk <22 GB free, GPU/CPU requirements, or flag off). See FIREBASE_SETUP.md section 5.";
    case "LanguageModel not defined":
      return "LanguageModel API missing: use desktop Chrome >= 139 (flag chrome://flags/#prompt-api-for-gemini-nano-multimodal-input may be needed).";
    default:
      return value;
  }
}
