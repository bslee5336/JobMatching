/** 후보자에게 공개되는 조건: 인증된 기관의 게시 중인 글 */
export const publicOrgWhere = { status: "OPEN", org: { verifyStatus: "VERIFIED" as const } };

/** 마감일이 있는 글(공고·과정)은 마감도 지나지 않아야 한다. 자동으로 닫는 작업은 10분마다라 조회할 때도 확인한다 */
export const openNow = (now = new Date()) => ({ ...publicOrgWhere, AND: [{ OR: [{ closesAt: null }, { closesAt: { gte: now } }] }] });
