import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

import { LiteYouTube } from "@/components/ui/lite-youtube";
import { youtubeEmbedUrl } from "@/lib/youtube-embed";

afterEach(cleanup);

describe("LiteYouTube", () => {
  it("shows only a poster and a named button until clicked: no iframe", () => {
    const { container } = render(<LiteYouTube id="TtLjD-Lh-vM" title="Demo" playLabel="Play video: Demo" />);
    expect(container.querySelector("iframe")).toBeNull();
    expect(container.querySelector("img")?.getAttribute("src")).toBe("https://i.ytimg.com/vi/TtLjD-Lh-vM/hqdefault.jpg");
    expect(screen.getByRole("button", { name: "Play video: Demo" })).toBeTruthy();
  });

  it("swaps in the privacy-enhanced player, with captions on, when clicked", () => {
    const { container } = render(<LiteYouTube id="TtLjD-Lh-vM" title="Demo" playLabel="Play video: Demo" />);
    fireEvent.click(screen.getByRole("button", { name: "Play video: Demo" }));
    const frame = container.querySelector("iframe");
    expect(frame?.getAttribute("title")).toBe("Demo");
    const src = new URL(frame!.getAttribute("src")!);
    expect(src.origin).toBe("https://www.youtube-nocookie.com");
    expect(src.searchParams.get("cc_load_policy")).toBe("1");
    expect(src.searchParams.get("autoplay")).toBe("1");
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("keeps the 16:9 box before and after, so nothing shifts", () => {
    const { container } = render(<LiteYouTube id="x" title="t" playLabel="p" />);
    const box = container.firstElementChild!;
    expect(box.className).toContain("aspect-video");
    fireEvent.click(screen.getByRole("button"));
    expect(container.firstElementChild).toBe(box);
    expect(box.className).toContain("aspect-video");
  });

  it("encodes the id into the embed URL", () => {
    expect(youtubeEmbedUrl("a/b")).toContain("/embed/a%2Fb?");
  });
});
