import "server-only";
import path from "node:path";

/** 업로드 파일 루트 (영상·서류·모델 캐시). 운영은 릴리스 폴더 밖 절대경로(DATA_DIR) */
export const dataDir = () => path.resolve(/*turbopackIgnore: true*/ process.env.DATA_DIR || path.join(process.cwd(), "data"));
