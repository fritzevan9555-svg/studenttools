import { describe, expect, it } from "vitest";
import { humanizeTurnitout } from "../../supabase/functions/rewrite-text/turnitout";

describe("Turnitout published humanizer", () => {
  it("applies the published phrase substitutions without translation", () => {
    expect(humanizeTurnitout("We delve into a comprehensive tapestry.").rewrittenText)
      .toBe("We explore a broad range.");
  });
  it("replaces longer phrases first and consumes existing commas", () => {
    expect(humanizeTurnitout("Furthermore, the interplay between ideas plays a pivotal role in illustrating progress. In conclusion, it works.").rewrittenText)
      .toBe("Also, balancing ideas clearly shows progress. To wrap up, it works.");
  });
  it("keeps quotations, citations, formatting, and numbers intact", () => {
    const text = 'We delve into 21 examples [delve into].\n“delve into” \\cite{delve into} (Smith, 2026)';
    expect(humanizeTurnitout(text).rewrittenText)
      .toBe('We explore 21 examples [delve into].\n“delve into” \\cite{delve into} (Smith, 2026)');
  });
  it("returns unmatched and Indonesian text unchanged rather than fabricating changes", () => {
    expect(humanizeTurnitout("Saya belajar bahasa Indonesia.")).toEqual({
      rewrittenText: "Saya belajar bahasa Indonesia.", replacementCount: 0,
    });
  });
  it("keeps HTML as plain text and does not insert preview markup", () => {
    expect(humanizeTurnitout('<img src=x onerror=alert(1)> delve into').rewrittenText)
      .toBe('<img src=x onerror=alert(1)> explore');
  });
});