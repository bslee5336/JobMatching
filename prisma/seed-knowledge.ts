// 상담 챗봇 안내 문서 (npm run db:seed:knowledge). slug+locale 기준으로 덮어쓴다.
// 원칙: 확실한 일반 원칙만 쓰고, 금액·기간 같은 수치는 바뀌므로 공식 출처 확인을 안내한다.
// 운영 전에 담당자가 각 공식 사이트와 대조해 검수해야 한다 (docs/04 §4.3).
import "dotenv/config";
import { PrismaClient } from "../src/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";

const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });

type Article = { slug: string; sourceUrl: string; tags: string[]; ko: [string, string]; vi: [string, string]; en: [string, string] };

const ARTICLES: Article[] = [
  {
    slug: "topik-basics",
    sourceUrl: "https://www.topik.go.kr",
    tags: ["topik", "한국어", "tiếng hàn", "korean", "시험", "thi"],
    ko: ["TOPIK(한국어능력시험) 기본", "TOPIK은 국립국제교육원이 주관하는 한국어능력시험입니다. TOPIK I은 1~2급, TOPIK II는 3~6급을 판정합니다. 성적은 발표일로부터 2년간 유효합니다. 베트남에서도 해마다 여러 차례 시행되며, 시험 일정·접수·장소는 공식 사이트에서 확인하세요. 고용허가제(E-9)용 EPS-TOPIK은 별도 시험입니다."],
    vi: ["Thông tin cơ bản về TOPIK", "TOPIK là kỳ thi năng lực tiếng Hàn do Viện Giáo dục Quốc tế Quốc gia Hàn Quốc (NIIED) tổ chức. TOPIK I đánh giá cấp 1–2, TOPIK II đánh giá cấp 3–6. Kết quả có hiệu lực 2 năm kể từ ngày công bố. Kỳ thi được tổ chức nhiều lần mỗi năm tại Việt Nam; hãy xem lịch thi, cách đăng ký và địa điểm trên trang chính thức. EPS-TOPIK cho chương trình EPS (E-9) là một kỳ thi khác."],
    en: ["TOPIK basics", "TOPIK is the Test of Proficiency in Korean run by Korea's National Institute for International Education (NIIED). TOPIK I covers levels 1–2 and TOPIK II covers levels 3–6. Results are valid for 2 years from the announcement date. The test is held several times a year, including in Vietnam; check dates, registration and venues on the official site. EPS-TOPIK for the EPS (E-9) program is a separate test."],
  },
  {
    slug: "visa-d4-language",
    sourceUrl: "https://www.studyinkorea.go.kr",
    tags: ["d-4", "d4", "어학연수", "du học tiếng", "language course", "visa", "비자", "서류", "giấy tờ", "documents"],
    ko: ["어학연수(D-4) 비자 준비", "대학 부설 한국어 교육기관에서 공부하려면 보통 D-4 비자를 받습니다. 일반적인 순서: ① 학교 지원·입학 허가(표준입학허가서) ② 서류 준비 — 여권, 최종 학력 증명서(아포스티유 또는 영사 확인이 필요한 경우가 많음), 재정 능력 증명, 학교가 요구하는 서류 ③ 주베트남 한국 공관 또는 비자 신청 센터에 신청. 필요한 재정 증빙 금액과 서류 목록은 학교와 공관 기준에 따라 다르고 바뀔 수 있으니 반드시 학교 안내와 공관 공지를 확인하세요. 어학연수 지원에 TOPIK 성적이 필수는 아닌 경우가 많습니다."],
    vi: ["Chuẩn bị visa du học tiếng (D-4)", "Để học tại trung tâm tiếng Hàn trực thuộc trường đại học, thường cần visa D-4. Các bước thông thường: ① nộp hồ sơ vào trường và nhận giấy báo nhập học (thư mời nhập học chuẩn) ② chuẩn bị giấy tờ — hộ chiếu, bằng cấp cao nhất (thường cần hợp pháp hóa lãnh sự hoặc apostille), chứng minh tài chính, giấy tờ trường yêu cầu ③ nộp tại cơ quan đại diện Hàn Quốc tại Việt Nam hoặc trung tâm tiếp nhận visa. Số tiền chứng minh tài chính và danh sách giấy tờ khác nhau theo trường và cơ quan lãnh sự, và có thể thay đổi, nên hãy kiểm tra hướng dẫn của trường và thông báo của cơ quan lãnh sự. Thường không bắt buộc có TOPIK khi đăng ký học tiếng."],
    en: ["Preparing for a language course (D-4) visa", "Studying at a university-affiliated Korean language institute usually requires a D-4 visa. Typical steps: (1) apply to the school and receive a certificate of admission, (2) prepare documents — passport, your highest diploma (often legalized or apostilled), proof of funds and anything the school asks for, (3) apply at the Korean embassy or consulate in Vietnam or its visa application center. The required funds and the document list depend on the school and the mission and can change, so always check the school's guide and the mission's notices. A TOPIK score is often not required for language courses."],
  },
  {
    slug: "visa-d2-degree",
    sourceUrl: "https://www.studyinkorea.go.kr",
    tags: ["d-2", "d2", "학위", "đại học", "thạc sĩ", "degree", "bachelor", "master", "유학", "du học"],
    ko: ["학위과정(D-2) 유학", "한국 대학의 학사·석사·박사 과정은 D-2 비자로 공부합니다. 대학마다 외국인 전형의 어학 기준이 다르며, 한국어 트랙은 TOPIK 성적, 영어 트랙은 IELTS·TOEFL 성적을 요구하는 경우가 많습니다. 입학 허가 후 학력 증명, 재정 능력 증명 등을 갖춰 비자를 신청합니다. 아르바이트(시간제 취업)는 출입국 당국의 허가를 받아야 하며 조건이 있습니다. 정확한 요건은 지원 대학 모집요강과 Study in Korea에서 확인하세요."],
    vi: ["Du học hệ đại học (D-2)", "Các chương trình cử nhân, thạc sĩ, tiến sĩ tại Hàn Quốc dùng visa D-2. Mỗi trường có tiêu chuẩn ngoại ngữ riêng cho sinh viên quốc tế: chương trình tiếng Hàn thường yêu cầu TOPIK, chương trình tiếng Anh thường yêu cầu IELTS hoặc TOEFL. Sau khi có giấy báo nhập học, bạn chuẩn bị giấy tờ học vấn, chứng minh tài chính… để xin visa. Làm thêm cần được cơ quan xuất nhập cảnh cho phép và có điều kiện. Hãy xem thông báo tuyển sinh của trường và trang Study in Korea để biết yêu cầu chính xác."],
    en: ["Degree study (D-2)", "Bachelor's, master's and doctoral programs in Korea use the D-2 visa. Language requirements differ by university: Korean-taught tracks often ask for TOPIK, English-taught tracks for IELTS or TOEFL. After admission you prepare academic records, proof of funds and other documents for the visa. Part-time work needs permission from immigration and has conditions. Check the university's admission guide and Study in Korea for exact requirements."],
  },
  {
    slug: "visa-e7",
    sourceUrl: "https://www.hikorea.go.kr",
    tags: ["e-7", "e7", "취업", "việc làm", "work visa", "전문인력", "kỹ sư", "skilled"],
    ko: ["특정활동(E-7) 취업 비자", "E-7은 한국 기업이 특정 직종에 외국인 전문·준전문·기능 인력을 채용할 때 쓰는 비자로, 고용하려는 기업이 있어야 합니다. 직종별로 학력·경력·임금 등 요건이 정해져 있고 수시로 바뀝니다. E-7-4(숙련기능인력)는 주로 이미 한국에서 E-9·E-10·H-2 등으로 일하며 점수 요건을 갖춘 사람이 전환하는 경로입니다. 해당 직종과 요건은 하이코리아 안내를 확인하세요."],
    vi: ["Visa lao động E-7", "E-7 là visa dành cho lao động nước ngoài có chuyên môn, bán chuyên môn hoặc tay nghề, khi doanh nghiệp Hàn Quốc tuyển dụng cho các ngành nghề nhất định — bạn cần có doanh nghiệp tuyển dụng. Mỗi ngành nghề có yêu cầu riêng về học vấn, kinh nghiệm, mức lương và thường xuyên thay đổi. E-7-4 (lao động lành nghề) chủ yếu dành cho người đang làm việc tại Hàn Quốc theo E-9, E-10, H-2… và đủ điểm để chuyển đổi. Hãy xem hướng dẫn trên HiKorea."],
    en: ["E-7 work visa", "E-7 is used when a Korean employer hires foreign professionals, semi-professionals or skilled workers for designated occupations; you need a sponsoring employer. Each occupation has requirements on education, experience and pay that change from time to time. E-7-4 (skilled worker) is mainly a transition route for people already working in Korea on E-9, E-10 or H-2 who meet points criteria. See HiKorea for occupations and requirements."],
  },
  {
    slug: "eps-e9",
    sourceUrl: "https://www.eps.go.kr",
    tags: ["e-9", "e9", "eps", "고용허가제", "xuất khẩu lao động", "lao động", "factory", "공장"],
    ko: ["고용허가제(E-9)는 정부 공식 경로로만", "E-9(비전문취업)는 한국과 베트남 정부 간 고용허가제(EPS)로만 진행됩니다. 베트남 정부 산하 해외노동 센터의 공고에 따라 EPS-TOPIK을 보고 구직 등록을 하며, 민간 업체나 개인이 E-9 채용을 알선하거나 수수료를 받을 수 없습니다. 이 플랫폼도 E-9 공고를 받지 않습니다. 공식 정보는 EPS 사이트와 베트남 정부 공식 공지를 확인하세요."],
    vi: ["Chương trình EPS (E-9) chỉ qua kênh chính phủ", "Visa E-9 (lao động phổ thông) chỉ thực hiện qua chương trình EPS giữa chính phủ Hàn Quốc và Việt Nam. Người lao động thi EPS-TOPIK và đăng ký theo thông báo của trung tâm lao động ngoài nước thuộc chính phủ Việt Nam. Doanh nghiệp tư nhân hay cá nhân không được môi giới tuyển E-9 hay thu phí. Nền tảng này cũng không nhận tin tuyển E-9. Hãy xem trang EPS và thông báo chính thức của chính phủ Việt Nam."],
    en: ["EPS (E-9) is only through the official government channel", "The E-9 (non-professional employment) visa runs only through the Employment Permit System between the Korean and Vietnamese governments. Workers take EPS-TOPIK and register following notices from the Vietnamese government's overseas labour center. Private companies or individuals may not broker E-9 hiring or charge fees for it, and this platform does not accept E-9 listings. Check the EPS site and official Vietnamese government notices."],
  },
  {
    slug: "broker-fraud",
    sourceUrl: "https://www.eps.go.kr",
    tags: ["사기", "브로커", "수수료", "lừa đảo", "môi giới", "phí", "fraud", "broker", "fee", "tiền"],
    ko: ["브로커·사기 주의", "이런 경우는 사기일 가능성이 큽니다: 비자나 일자리를 '보장'한다며 큰 선금을 요구, 정부 경로(E-9)를 민간이 대신해 준다고 함, 서류 위조를 제안, 개인 계좌로 송금 요구. 돈을 보내기 전에 기관 이름과 허가 여부를 공식 사이트에서 확인하고, 의심되면 플랫폼 담당자에게 알려 주세요. 위조 서류로 비자를 신청하면 입국 금지 등 큰 불이익을 받을 수 있습니다."],
    vi: ["Cảnh giác môi giới, lừa đảo", "Những dấu hiệu dễ là lừa đảo: đòi đặt cọc lớn và 'cam kết' có visa hay việc làm, nói có thể làm thay kênh chính phủ (E-9), đề nghị làm giả giấy tờ, yêu cầu chuyển tiền vào tài khoản cá nhân. Trước khi chuyển tiền, hãy kiểm tra tên và giấy phép của tổ chức trên trang chính thức; nếu nghi ngờ, hãy báo cho nhân viên nền tảng. Nộp hồ sơ visa bằng giấy tờ giả có thể bị cấm nhập cảnh và chịu hậu quả nghiêm trọng."],
    en: ["Beware of brokers and fraud", "These are common fraud signs: a large upfront payment with a 'guaranteed' visa or job, claims to handle the government channel (E-9) privately, offers to forge documents, or requests to pay into a personal account. Before paying, check the organization's name and license on official sites, and tell platform staff if something seems wrong. Applying with forged documents can lead to an entry ban and other serious consequences."],
  },
  {
    slug: "visa-d10",
    sourceUrl: "https://www.hikorea.go.kr",
    tags: ["d-10", "d10", "구직", "tìm việc", "job seeking", "졸업", "tốt nghiệp", "graduate"],
    ko: ["구직(D-10) 비자", "D-10은 한국에서 일자리를 찾는 동안 머무를 수 있는 비자로, 한국 대학 졸업 유학생 등 요건을 갖춘 사람이 대상입니다. 구직 활동 범위와 체류 기간, 전환 가능한 취업 비자에 조건이 있으니 하이코리아에서 확인하세요."],
    vi: ["Visa tìm việc (D-10)", "D-10 cho phép lưu trú tại Hàn Quốc trong thời gian tìm việc, dành cho người đủ điều kiện như du học sinh tốt nghiệp đại học Hàn Quốc. Phạm vi tìm việc, thời gian lưu trú và loại visa lao động có thể chuyển đổi đều có điều kiện; hãy xem HiKorea."],
    en: ["Job-seeking (D-10) visa", "D-10 lets eligible people, such as graduates of Korean universities, stay in Korea while looking for work. Job-search activities, length of stay and which work visas you can change to have conditions; check HiKorea."],
  },
  {
    slug: "platform-apply",
    sourceUrl: "/opportunities",
    tags: ["지원", "ứng tuyển", "apply", "연락처", "liên hệ", "contact", "동의", "đồng ý", "consent", "platform", "nền tảng"],
    ko: ["K-Bridge VN에서 지원하는 방법", "기회 상세 화면에서 내 적격성 판정을 확인한 뒤, 정보 공유에 동의하고 지원합니다. 지원 불가로 판정된 기회에는 지원할 수 없습니다. 기업·대학에는 처음에 프로필 요약만 보이고, 연락처는 면접 단계(유학원은 상담 수락) 이후에 공개됩니다. 진행 상태는 '지원 현황'에서 볼 수 있습니다."],
    vi: ["Cách ứng tuyển trên K-Bridge VN", "Trên trang chi tiết cơ hội, hãy xem kết quả kiểm tra điều kiện, đồng ý chia sẻ thông tin rồi ứng tuyển. Không thể ứng tuyển cơ hội bị đánh giá là không đủ điều kiện. Doanh nghiệp và trường lúc đầu chỉ thấy tóm tắt hồ sơ; thông tin liên hệ chỉ hiện từ vòng phỏng vấn (với trung tâm du học là khi nhận tư vấn). Xem tiến độ ở mục 'Tình trạng hồ sơ'."],
    en: ["How to apply on K-Bridge VN", "On an opportunity's page, check your eligibility result, agree to share your information and apply. You can't apply to options marked ineligible. Employers and universities first see only a profile summary; contact details are shown from the interview stage (for agencies, once they accept the consultation). Track progress under 'Applications'."],
  },
];

async function main() {
  let n = 0;
  let kept = 0;
  for (const a of ARTICLES) {
    for (const locale of ["ko", "vi", "en"] as const) {
      const [title, body] = a[locale];
      // 운영자가 화면에서 고친 문서(editedAt)는 덮어쓰지 않는다 (AD-04)
      const cur = await db.knowledgeArticle.findUnique({ where: { slug_locale: { slug: a.slug, locale } }, select: { editedAt: true } });
      if (cur?.editedAt) {
        kept++;
        continue;
      }
      await db.knowledgeArticle.upsert({
        where: { slug_locale: { slug: a.slug, locale } },
        create: { slug: a.slug, locale, title, body, sourceUrl: a.sourceUrl, tags: a.tags },
        update: { title, body, sourceUrl: a.sourceUrl, tags: a.tags },
      });
      n++;
    }
  }
  console.log(`[seed:knowledge] ${n} articles, ${kept} kept (edited by staff)`);
}

main().finally(() => db.$disconnect());
