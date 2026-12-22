/** 인증 뒤에 다시 확인할 일이 있는 기관: 새로 올린 서류 또는 이름 변경 요청 (심사 화면 탭·대시보드 숫자 공용) */
export const followUpWhere = {
  verifyStatus: "VERIFIED" as const,
  OR: [{ documents: { some: { status: "PENDING" } } }, { pendingNameAt: { not: null } }],
};
