import { afterEach, describe, expect, it } from "vitest";
import { tiktokPixelId } from "@/lib/config/public-env";

const saved = process.env.NEXT_PUBLIC_TIKTOK_PIXEL_ID;
afterEach(() => {
  if (saved === undefined) delete process.env.NEXT_PUBLIC_TIKTOK_PIXEL_ID;
  else process.env.NEXT_PUBLIC_TIKTOK_PIXEL_ID = saved;
});

describe("tiktokPixelId", () => {
  it("returns the configured pixel ID", () => {
    process.env.NEXT_PUBLIC_TIKTOK_PIXEL_ID = "DCBC15RC77U05GML5QMG";
    expect(tiktokPixelId()).toBe("DCBC15RC77U05GML5QMG");
  });

  it("is null when unset or empty", () => {
    delete process.env.NEXT_PUBLIC_TIKTOK_PIXEL_ID;
    expect(tiktokPixelId()).toBeNull();
    process.env.NEXT_PUBLIC_TIKTOK_PIXEL_ID = "";
    expect(tiktokPixelId()).toBeNull();
  });

  it("treats anything that could break out of the inline bootstrap as unset", () => {
    for (const bad of ["ABC');alert(1);('", "DCBC15RC77U05GML5QMG ", "dcbc15rc77u05gml5qmg", "ABC", "DCBC15RC77U05GML5QMG\n"]) {
      process.env.NEXT_PUBLIC_TIKTOK_PIXEL_ID = bad;
      expect(tiktokPixelId()).toBeNull();
    }
  });
});
