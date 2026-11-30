import { describeAvailability } from "../src/utils/errors";

describe("describeAvailability", () => {
  it("explains Prompt API states", () => {
    expect(describeAvailability("downloadable")).toMatch(/click/);
    expect(describeAvailability("LanguageModel not defined")).toMatch(/Chrome/);
  });
});
