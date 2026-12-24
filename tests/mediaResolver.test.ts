import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  buildEmbedUrl,
  detectSocialPlatform,
  isAllowedSocialUrl,
} from "../src/lib/mediaResolver";
import {
  getStreamEntry,
  parseInstagramEmbedHtml,
  parseTikWmPayload,
  registerStreamUrl,
} from "../src/lib/directVideoExtractor";
import { RepostItemSchema } from "../src/lib/types";

describe("Media Resolver SSRF & Embeds", () => {
  it("allows only official HTTPS Instagram and TikTok domains", () => {
    assert.equal(isAllowedSocialUrl("https://www.tiktok.com/@user/video/123456"), true);
    assert.equal(isAllowedSocialUrl("https://vm.tiktok.com/ZMabcdef/"), true);
    assert.equal(isAllowedSocialUrl("https://vt.tiktok.com/ZSabcdef/"), true);
    assert.equal(isAllowedSocialUrl("https://www.instagram.com/reel/AbCdEf/"), true);
    assert.equal(isAllowedSocialUrl("https://instagr.am/p/AbCdEf/"), true);
  });

  it("blocks SSRF attempts, non-HTTPS URLs, credentials, and foreign hosts", () => {
    assert.equal(isAllowedSocialUrl("http://127.0.0.1:3000/api/rooms"), false);
    assert.equal(isAllowedSocialUrl("https://127.0.0.1/"), false);
    assert.equal(isAllowedSocialUrl("http://localhost:3000/"), false);
    assert.equal(isAllowedSocialUrl("http://www.tiktok.com/@user/video/123"), false);
    assert.equal(isAllowedSocialUrl("https://evil.example.com/@user/video/123"), false);
    assert.equal(isAllowedSocialUrl("https://tiktok.com.evil.com/video/123"), false);
    assert.equal(isAllowedSocialUrl("https://user:pass@www.tiktok.com/@a/video/1"), false);
    assert.equal(isAllowedSocialUrl("javascript:alert(1)"), false);
  });

  it("detects platform accurately", () => {
    assert.equal(detectSocialPlatform("https://vm.tiktok.com/ZM123/"), "tiktok");
    assert.equal(detectSocialPlatform("https://www.instagram.com/reel/Xyz/"), "instagram");
    assert.equal(detectSocialPlatform("https://youtube.com/watch?v=123"), null);
  });

  it("builds official TikTok Player v1 and Instagram captioned embed URLs", () => {
    const tt = buildEmbedUrl("https://www.tiktok.com/@creator/video/7123456789012345678");
    assert.equal(tt.platform, "tiktok");
    assert.equal(
      tt.embedUrl,
      "https://www.tiktok.com/player/v1/7123456789012345678?music_info=1&description=1&rel=0&autoplay=1&loop=1"
    );

    const ig = buildEmbedUrl("https://www.instagram.com/reel/C8abcDEF123/?igsh=xyz");
    assert.equal(ig.platform, "instagram");
    assert.equal(
      ig.embedUrl,
      "https://www.instagram.com/reel/C8abcDEF123/embed/captioned/"
    );
  });

  it("registers and retrieves ephemeral stream IDs securely", () => {
    const id = registerStreamUrl("https://cdn.example.com/video.mp4", "instagram");
    assert.match(id, /^[a-f0-9]{24}$/);
    const entry = getStreamEntry(id);
    assert.equal(entry?.videoUrl, "https://cdn.example.com/video.mp4");
    assert.equal(entry?.platform, "instagram");
    assert.equal(getStreamEntry("invalid-id"), null);
  });

  it("parses direct video URL from Instagram embed HTML", () => {
    const html = `
      <script>
        var data = {"video_url":"https:\\/\\/scontent.cdninstagram.com\\/v\\/t50\\/reel.mp4?token=1\\u0026a=2","display_url":"https:\\/\\/scontent.cdninstagram.com\\/cover.jpg","username":"chef.demo"};
      </script>
    `;
    const parsed = parseInstagramEmbedHtml(html);
    assert.equal(
      parsed?.videoUrl,
      "https://scontent.cdninstagram.com/v/t50/reel.mp4?token=1&a=2"
    );
    assert.equal(parsed?.creatorHandle, "@chef.demo");
    assert.equal(parsed?.thumbnailUrl, "https://scontent.cdninstagram.com/cover.jpg");
  });

  it("parses TikWM JSON response for direct watermark-free MP4", () => {
    const parsed = parseTikWmPayload({
      code: 0,
      data: {
        play: "https://v16.tiktokcdn.com/video.mp4",
        cover: "https://p16.tiktokcdn.com/cover.jpg",
        title: "Incroyable repost",
        duration: 14.6,
        author: { unique_id: "alice.tok" },
      },
    });
    assert.equal(parsed?.videoUrl, "https://v16.tiktokcdn.com/video.mp4");
    assert.equal(parsed?.creatorHandle, "@alice.tok");
    assert.equal(parsed?.durationSec, 15);
  });

  it("accepts long signed Instagram/TikTok CDN thumbnail URLs in RepostItemSchema", () => {
    const longThumb = `https://scontent.cdninstagram.com/v/t51.2885-15/cover.jpg?${"sig=".padEnd(1200, "a")}`;
    const result = RepostItemSchema.safeParse({
      id: "resolved-instagram-abc123",
      platform: "instagram",
      sourceUrl: "https://www.instagram.com/reel/C8abcDEF123/",
      embedOrMediaUrl: "https://www.instagram.com/reel/C8abcDEF123/embed/captioned/",
      directVideoUrl: "/api/media/stream?id=0123456789abcdef01234567",
      thumbnailUrl: longThumb,
      creatorHandle: "@creator.demo",
      captionClean: "Super reel",
      audioTitle: "Audio original Instagram",
      durationSec: 30,
    });
    assert.equal(result.success, true);
  });
});
