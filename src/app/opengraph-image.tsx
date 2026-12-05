import { SHARE_IMAGE_ALT, shareImage } from "@/lib/shareImage";

export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt = SHARE_IMAGE_ALT;

export default function Image() {
  return shareImage();
}
