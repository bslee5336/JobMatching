import type { Locale } from "@/lib/i18n/config";

// 역할별 사용 설명서 (Phase 14). 화면이나 규칙을 바꾸면 세 언어를 함께 고친다
export const GUIDE_WHO = ["candidate", "company", "agency", "university", "labor"] as const;
export type GuideWho = (typeof GUIDE_WHO)[number];
export const isGuideWho = (s: string): s is GuideWho => (GUIDE_WHO as readonly string[]).includes(s);

type Step = { title: string; lines: string[]; path?: string };
type Guide = { intro: string; steps: Step[]; faq: { q: string; a: string }[] };

const KO_JOIN = (docs: string): Step => ({ title: "가입하고 인증받기", lines: ["회원가입에서 기관 유형을 고르고 기본 정보를 적습니다.", docs, "운영자가 확인하면 알림이 옵니다. 인증 전에도 글을 써 둘 수 있지만 게시는 인증 뒤에 됩니다."], path: "/org/verify" });
const KO_POST: Step = { title: "글 올리기", lines: ["하나씩 쓰거나 엑셀로 한 번에 100건까지 올립니다.", "올린 글은 임시 저장됩니다. 확인한 뒤 게시를 누르세요.", "보증금 요구나 차별 조건이 있으면 공개 전에 운영자가 확인합니다."], path: "/org/opportunities" };
const KO_TEAM: Step = { title: "담당자와 함께 쓰기", lines: ["대표가 구성원을 초대합니다. 초대 링크는 7일 동안 한 번만 쓸 수 있습니다.", "내부 메모와 평가는 후보자에게 보이지 않습니다."], path: "/org/team" };
const KO_FEE = { q: "비용이 드나요?", a: "무료 요금제로 2건까지 동시에 게시할 수 있습니다. 더 필요하면 정산 화면에서 요금제를 고르세요." };
const KO_CONTACT = { q: "연락처는 언제 보이나요?", a: "면접 단계부터 보입니다. 그 전에는 서류 심사로 넘긴 뒤 메시지로 대화할 수 있습니다." };

const VI_JOIN = (docs: string): Step => ({ title: "Đăng ký và xác minh", lines: ["Khi đăng ký, chọn loại tổ chức và điền thông tin cơ bản.", docs, "Bạn sẽ nhận thông báo khi quản trị viên kiểm tra xong. Trước đó bạn vẫn có thể soạn tin, nhưng chỉ đăng được sau khi xác minh."], path: "/org/verify" });
const VI_POST: Step = { title: "Đăng tin", lines: ["Soạn từng tin hoặc tải lên tối đa 100 tin cùng lúc bằng Excel.", "Tin được lưu nháp. Hãy kiểm tra rồi bấm đăng.", "Nếu tin có yêu cầu đặt cọc hoặc điều kiện phân biệt đối xử, quản trị viên sẽ kiểm tra trước khi công khai."], path: "/org/opportunities" };
const VI_TEAM: Step = { title: "Làm việc cùng đồng nghiệp", lines: ["Người đại diện mời thành viên. Liên kết mời dùng được một lần trong 7 ngày.", "Ứng viên không thấy ghi chú và đánh giá nội bộ."], path: "/org/team" };
const VI_FEE = { q: "Có mất phí không?", a: "Gói miễn phí cho phép đăng cùng lúc 2 tin. Nếu cần nhiều hơn, hãy chọn gói ở trang thanh toán." };
const VI_CONTACT = { q: "Khi nào thấy được thông tin liên hệ?", a: "Từ bước phỏng vấn. Trước đó, bạn có thể nhắn tin sau khi chuyển hồ sơ sang bước xét duyệt." };

const EN_JOIN = (docs: string): Step => ({ title: "Sign up and get verified", lines: ["Choose your organization type when you sign up and fill in the basics.", docs, "You are notified once our team has checked them. You can write drafts before that, but publishing needs verification."], path: "/org/verify" });
const EN_POST: Step = { title: "Add listings", lines: ["Write them one by one, or upload up to 100 at once from Excel.", "They are saved as drafts. Review them, then publish.", "Listings that ask for deposits or contain discriminatory conditions are checked by our team before they go public."], path: "/org/opportunities" };
const EN_TEAM: Step = { title: "Work with your team", lines: ["The owner invites members. Each invitation link works once, within 7 days.", "Candidates never see internal notes or ratings."], path: "/org/team" };
const EN_FEE = { q: "Does it cost anything?", a: "The free plan keeps up to 2 listings open at once. Choose a plan on the billing page if you need more." };
const EN_CONTACT = { q: "When can I see contact details?", a: "From the interview stage. Before that you can exchange messages once you move the application to review." };

export const GUIDES: Record<Locale, Record<GuideWho, Guide>> = {
  ko: {
    candidate: {
      intro: "가입부터 합격까지 순서대로 안내합니다. 후보자는 돈을 내지 않습니다.",
      steps: [
        { title: "이력서 올리기", lines: ["PDF, 워드 파일이나 사진을 올리면 프로필의 빈 칸이 채워집니다.", "채워진 내용이 맞는지 확인하고 틀린 곳을 고치세요."], path: "/profile" },
        { title: "한국어 성적 넣기", lines: ["TOPIK 급수를 넣고 성적표를 올리면 검증 표시가 붙습니다.", "성적이 없으면 레벨 테스트로 수준을 볼 수 있습니다. TOPIK 성적을 대신하지는 않습니다."], path: "/level-test" },
        { title: "추천 보기", lines: ["비자와 한국어 조건이 맞는 일자리와 유학 과정을 이유와 함께 보여 줍니다.", "모자란 조건이 있으면 무엇을 채워야 하는지 알려 줍니다."], path: "/matches" },
        { title: "지원하거나 상담 신청하기", lines: ["마음에 드는 글을 열어 지원하거나 유학원에 상담을 신청합니다.", "보내기 전에 어떤 정보를 기관에 주는지 확인하고 동의합니다."], path: "/opportunities" },
        { title: "면접과 결과 확인하기", lines: ["기관이 면접 시간을 제안하면 그중 하나를 고릅니다. 한국과 베트남 시간이 함께 보입니다.", "합격 제안이 오면 지원 현황에서 수락합니다."], path: "/my/applications" },
      ],
      faq: [
        { q: "보증금이나 소개비를 달라고 합니다.", a: "보내지 마세요. 글이나 대화 화면의 신고하기를 눌러 알려 주세요." },
        { q: "내 이름과 연락처는 누가 보나요?", a: "검색과 추천에서는 이름과 연락처가 보이지 않습니다. 연락처는 지원한 기관에 면접 단계부터, 상담을 신청한 유학원에는 상담이 수락된 뒤 보입니다." },
        { q: "만 18세가 안 됐습니다.", a: "대학 지원과 유학 상담 전에 보호자 동의가 필요합니다. 프로필에서 보호자에게 확인을 요청하세요." },
      ],
    },
    company: {
      intro: "공고를 올리고 맞는 후보자를 만나 채용하기까지의 순서입니다.",
      steps: [
        KO_JOIN("인증 화면에서 사업자등록증을 올립니다."), KO_POST,
        { title: "후보자 찾기", lines: ["공고마다 맞는 후보자를 이유와 함께 추천합니다.", "후보자 찾기에서 직접 검색해 지원을 제안할 수도 있습니다."], path: "/org/candidates" },
        { title: "지원자 관리하기", lines: ["서류 심사, 면접, 합격 제안 순서로 단계를 옮깁니다. 바뀔 때마다 후보자에게 알림이 갑니다.", "서류 심사부터 메시지를 주고받고 면접 시간을 최대 3개 제안할 수 있습니다."], path: "/org/applications" }, KO_TEAM,
      ],
      faq: [KO_FEE, KO_CONTACT, { q: "E-9 비자로 채용할 수 있나요?", a: "이 서비스에서는 할 수 없습니다. E-9는 정부 간 고용허가제로만 채용합니다." }],
    },
    agency: {
      intro: "학생 상담을 받고 대학 지원을 대행하기까지의 순서입니다.",
      steps: [
        KO_JOIN("인증 화면에서 사업자등록증과 유학원 인가증을 올립니다."),
        { title: "상담 서비스 올리기", lines: ["과정, 상담 언어, 지점과 함께 학생이 내는 수수료를 반드시 적습니다.", "저장한 뒤 게시를 눌러야 학생에게 보입니다."], path: "/org/opportunities" },
        { title: "상담 신청 받기", lines: ["신청을 수락하면 메시지와 일정 제안을 쓸 수 있습니다.", "상담마다 담당자를 정할 수 있습니다."], path: "/org/applications" },
        { title: "대학과 제휴하기", lines: ["함께 일할 대학에 제휴를 요청합니다. 대학이 승인해야 대행 지원을 할 수 있습니다."], path: "/org/partners" },
        { title: "대신 지원하기", lines: ["학생이 지원 대행을 맡기면 지원서 초안을 만듭니다.", "학생이 내용을 확인하고 동의해야 대학에 제출됩니다."], path: "/org/students" }, KO_TEAM,
      ],
      faq: [KO_FEE, { q: "학생 연락처는 언제 보이나요?", a: "상담 신청을 수락한 뒤 보입니다." }],
    },
    university: {
      intro: "과정을 올리고 유학생을 모집하기까지의 순서입니다.",
      steps: [
        KO_JOIN("인증 화면에서 사업자등록증(고유번호증)을 올립니다."), KO_POST,
        { title: "학생 찾기", lines: ["과정마다 요건에 맞는 학생을 추천합니다.", "후보자 찾기에서 직접 검색해 지원을 제안할 수도 있습니다."], path: "/org/candidates" },
        { title: "지원자 심사하기", lines: ["심사, 면접, 입학 제안 순서로 단계를 옮깁니다.", "TOPIK 급수 같은 조건을 걸어 입학을 제안할 수 있습니다. 학생이 조건을 채우면 확인해서 합격 처리합니다."], path: "/org/applications" },
        { title: "유학원과 함께 모집하기", lines: ["제휴 요청을 승인한 유학원만 학생을 대신해 지원할 수 있습니다.", "유학원별 지원, 합격, 입학 수를 볼 수 있습니다."], path: "/org/partners" },
        { title: "어학당과 학위과정 묶기", lines: ["어학 과정과 학위과정을 묶어 올리면 학생이 어학당부터 이어서 지원합니다."], path: "/org/pathways" }, KO_TEAM,
      ],
      faq: [KO_FEE, KO_CONTACT],
    },
    labor: {
      intro: "근로자를 등록하고 출국까지 관리하는 순서입니다.",
      steps: [
        KO_JOIN("인증 화면에서 사업자등록증과 송출 허가증을 올립니다."),
        { title: "근로자 등록하기", lines: ["근로자 본인의 이메일로 등록합니다. 본인에게 6자리 확인 코드가 갑니다.", "본인이 7일 안에 코드를 넣고 동의해야 계정이 열립니다."], path: "/org/workers" },
        { title: "출국까지 관리하기", lines: ["한국 근무에 합격하면 계약, 교육, 건강검진, 비자, 출국 순서로 단계를 표시합니다.", "근로자와 기업은 진행 상황을 볼 수만 있습니다."], path: "/org/workers" }, KO_TEAM,
      ],
      faq: [{ q: "몇 명까지 등록할 수 있나요?", a: "무료 요금제는 10명까지입니다. 더 필요하면 정산 화면에서 요금제를 고르세요." }, { q: "근로자가 위임을 취소할 수 있나요?", a: "네. 근로자는 지원 현황에서 언제든 취소할 수 있습니다." }],
    },
  },
  vi: {
    candidate: {
      intro: "Hướng dẫn từng bước từ đăng ký đến trúng tuyển. Ứng viên không phải trả tiền.",
      steps: [
        { title: "Tải CV lên", lines: ["Tải lên tệp PDF, Word hoặc ảnh để điền các ô còn trống trong hồ sơ.", "Hãy kiểm tra nội dung đã điền và sửa chỗ sai."], path: "/profile" },
        { title: "Nhập điểm tiếng Hàn", lines: ["Nhập cấp TOPIK và tải bảng điểm lên để được đánh dấu đã xác minh.", "Nếu chưa có điểm, bạn có thể làm bài kiểm tra trình độ. Bài này không thay thế điểm TOPIK."], path: "/level-test" },
        { title: "Xem gợi ý", lines: ["Hệ thống hiển thị việc làm và khóa du học hợp điều kiện visa và tiếng Hàn, kèm lý do.", "Nếu còn thiếu điều kiện, bạn sẽ biết cần bổ sung gì."], path: "/matches" },
        { title: "Ứng tuyển hoặc xin tư vấn", lines: ["Mở tin bạn thích để ứng tuyển, hoặc gửi yêu cầu tư vấn cho trung tâm du học.", "Trước khi gửi, bạn xem và đồng ý thông tin nào được chuyển cho tổ chức."], path: "/opportunities" },
        { title: "Phỏng vấn và xem kết quả", lines: ["Khi tổ chức đề xuất giờ phỏng vấn, hãy chọn một giờ. Giờ Hàn Quốc và Việt Nam hiển thị cùng nhau.", "Khi có đề nghị nhận, hãy chấp nhận ở trang đơn ứng tuyển."], path: "/my/applications" },
      ],
      faq: [
        { q: "Có người yêu cầu đặt cọc hoặc trả phí giới thiệu.", a: "Đừng gửi tiền. Hãy bấm Báo cáo trong tin đăng hoặc cuộc trò chuyện để báo cho chúng tôi." },
        { q: "Ai thấy tên và thông tin liên hệ của tôi?", a: "Tên và liên hệ không hiển thị trong tìm kiếm và gợi ý. Tổ chức bạn ứng tuyển thấy liên hệ từ bước phỏng vấn, còn trung tâm du học thấy sau khi nhận yêu cầu tư vấn." },
        { q: "Tôi chưa đủ 18 tuổi.", a: "Bạn cần sự đồng ý của người giám hộ trước khi nộp hồ sơ đại học hoặc xin tư vấn du học. Hãy gửi yêu cầu xác nhận từ trang hồ sơ." },
      ],
    },
    company: {
      intro: "Các bước từ đăng tin, gặp ứng viên phù hợp đến tuyển dụng.",
      steps: [
        VI_JOIN("Tải giấy đăng ký kinh doanh lên ở trang xác minh."), VI_POST,
        { title: "Tìm ứng viên", lines: ["Mỗi tin có danh sách ứng viên phù hợp kèm lý do.", "Bạn cũng có thể tự tìm và mời ứng tuyển ở trang tìm ứng viên."], path: "/org/candidates" },
        { title: "Quản lý hồ sơ", lines: ["Chuyển hồ sơ qua các bước xét duyệt, phỏng vấn, đề nghị nhận. Ứng viên được thông báo mỗi lần thay đổi.", "Từ bước xét duyệt, bạn có thể nhắn tin và đề xuất tối đa 3 giờ phỏng vấn."], path: "/org/applications" }, VI_TEAM,
      ],
      faq: [VI_FEE, VI_CONTACT, { q: "Có thể tuyển bằng visa E-9 không?", a: "Không thể trên dịch vụ này. E-9 chỉ được tuyển qua chương trình EPS giữa hai chính phủ." }],
    },
    agency: {
      intro: "Các bước từ nhận tư vấn học sinh đến nộp hồ sơ đại học thay.",
      steps: [
        VI_JOIN("Tải giấy đăng ký kinh doanh và giấy phép tư vấn du học lên ở trang xác minh."),
        { title: "Đăng dịch vụ tư vấn", lines: ["Ghi khóa học, ngôn ngữ tư vấn, chi nhánh và bắt buộc ghi khoản phí học sinh phải trả.", "Sau khi lưu, hãy bấm đăng để học sinh nhìn thấy."], path: "/org/opportunities" },
        { title: "Nhận yêu cầu tư vấn", lines: ["Khi chấp nhận yêu cầu, bạn có thể nhắn tin và đề xuất lịch hẹn.", "Có thể chọn người phụ trách cho từng học sinh."], path: "/org/applications" },
        { title: "Liên kết với trường", lines: ["Gửi yêu cầu liên kết đến trường. Trường phải chấp thuận thì bạn mới nộp hồ sơ thay được."], path: "/org/partners" },
        { title: "Nộp hồ sơ thay", lines: ["Khi học sinh ủy quyền, bạn soạn bản nháp hồ sơ.", "Hồ sơ chỉ được gửi đến trường sau khi học sinh kiểm tra và đồng ý."], path: "/org/students" }, VI_TEAM,
      ],
      faq: [VI_FEE, { q: "Khi nào thấy được liên hệ của học sinh?", a: "Sau khi bạn chấp nhận yêu cầu tư vấn." }],
    },
    university: {
      intro: "Các bước từ đăng khóa học đến tuyển du học sinh.",
      steps: [
        VI_JOIN("Tải giấy đăng ký hoạt động của trường lên ở trang xác minh."), VI_POST,
        { title: "Tìm học sinh", lines: ["Mỗi khóa học có danh sách học sinh đáp ứng yêu cầu.", "Bạn cũng có thể tự tìm và mời nộp hồ sơ ở trang tìm ứng viên."], path: "/org/candidates" },
        { title: "Xét hồ sơ", lines: ["Chuyển hồ sơ qua các bước xét duyệt, phỏng vấn, đề nghị nhập học.", "Có thể mời nhập học kèm điều kiện như cấp TOPIK. Khi học sinh đạt điều kiện, bạn xác nhận và cho trúng tuyển."], path: "/org/applications" },
        { title: "Tuyển sinh cùng trung tâm du học", lines: ["Chỉ trung tâm được bạn chấp thuận liên kết mới nộp hồ sơ thay học sinh được.", "Bạn xem được số hồ sơ, trúng tuyển và nhập học theo từng trung tâm."], path: "/org/partners" },
        { title: "Ghép khóa tiếng với khóa đại học", lines: ["Khi ghép hai khóa thành một gói, học sinh có thể học tiếng rồi nộp tiếp lên đại học."], path: "/org/pathways" }, VI_TEAM,
      ],
      faq: [VI_FEE, VI_CONTACT],
    },
    labor: {
      intro: "Các bước từ đăng ký người lao động đến khi xuất cảnh.",
      steps: [
        VI_JOIN("Tải giấy đăng ký kinh doanh và giấy phép đưa người lao động đi nước ngoài lên ở trang xác minh."),
        { title: "Đăng ký người lao động", lines: ["Đăng ký bằng email của chính người lao động. Họ sẽ nhận mã xác nhận 6 số.", "Tài khoản chỉ mở khi họ nhập mã và đồng ý trong 7 ngày."], path: "/org/workers" },
        { title: "Theo dõi đến khi xuất cảnh", lines: ["Khi trúng tuyển việc ở Hàn Quốc, đánh dấu các bước hợp đồng, đào tạo, khám sức khỏe, visa và xuất cảnh.", "Người lao động và doanh nghiệp chỉ xem được tiến độ."], path: "/org/workers" }, VI_TEAM,
      ],
      faq: [{ q: "Đăng ký được bao nhiêu người?", a: "Gói miễn phí cho phép 10 người. Nếu cần nhiều hơn, hãy chọn gói ở trang thanh toán." }, { q: "Người lao động có thể hủy ủy quyền không?", a: "Có. Họ có thể hủy bất cứ lúc nào ở trang đơn ứng tuyển." }],
    },
  },
  en: {
    candidate: {
      intro: "Step by step, from signing up to being accepted. Candidates never pay.",
      steps: [
        { title: "Upload your resume", lines: ["Upload a PDF, a Word file or a photo to fill in the empty fields of your profile.", "Check what was filled in and correct any mistakes."], path: "/profile" },
        { title: "Add your Korean score", lines: ["Enter your TOPIK level and upload the certificate to get a verified mark.", "No score yet? Take the level test to see where you stand. It does not replace TOPIK."], path: "/level-test" },
        { title: "See your matches", lines: ["You see jobs and study programs that fit your visa and Korean level, with reasons.", "If something is missing, you are told what to work on."], path: "/matches" },
        { title: "Apply or ask for advice", lines: ["Open a listing you like and apply, or request a consultation with a study-abroad agency.", "Before you send it, you see and agree to what is shared with the organization."], path: "/opportunities" },
        { title: "Interview and result", lines: ["When an organization suggests interview times, pick one. Korean and Vietnamese times are shown together.", "When you receive an offer, accept it on the applications page."], path: "/my/applications" },
      ],
      faq: [
        { q: "Someone asks for a deposit or a placement fee.", a: "Don't send money. Use Report on the listing or in the conversation to tell us." },
        { q: "Who sees my name and contact details?", a: "They are hidden in search and recommendations. An organization you apply to sees your contact details from the interview stage, and an agency sees them after accepting your consultation request." },
        { q: "I am under 18.", a: "You need a guardian's consent before applying to a university or asking an agency for advice. Request it from your profile." },
      ],
    },
    company: {
      intro: "From posting a job to meeting and hiring the right candidate.",
      steps: [
        EN_JOIN("Upload your business registration on the verification page."), EN_POST,
        { title: "Find candidates", lines: ["Each job comes with recommended candidates and the reasons.", "You can also search yourself and invite people to apply."], path: "/org/candidates" },
        { title: "Manage applications", lines: ["Move applications through review, interview and offer. Candidates are notified each time.", "From the review stage you can exchange messages and suggest up to 3 interview times."], path: "/org/applications" }, EN_TEAM,
      ],
      faq: [EN_FEE, EN_CONTACT, { q: "Can we hire on an E-9 visa?", a: "Not through this service. E-9 workers are only recruited through the government EPS program." }],
    },
    agency: {
      intro: "From receiving consultation requests to applying to universities for students.",
      steps: [
        EN_JOIN("Upload your business registration and study-abroad agency license on the verification page."),
        { title: "Add your service", lines: ["List programs, languages and branches. The fee students pay is required.", "Save it, then publish it so students can see it."], path: "/org/opportunities" },
        { title: "Take requests", lines: ["Once you accept a request you can send messages and suggest appointments.", "You can assign a counselor to each student."], path: "/org/applications" },
        { title: "Partner with universities", lines: ["Send a partnership request. You can apply for students only after the university approves it."], path: "/org/partners" },
        { title: "Apply for students", lines: ["When a student authorizes you, prepare a draft application.", "It goes to the university only after the student has checked it and agreed."], path: "/org/students" }, EN_TEAM,
      ],
      faq: [EN_FEE, { q: "When can I see a student's contact details?", a: "After you accept the consultation request." }],
    },
    university: {
      intro: "From posting programs to enrolling international students.",
      steps: [
        EN_JOIN("Upload your institution's registration certificate on the verification page."), EN_POST,
        { title: "Find students", lines: ["Each program comes with students who meet its requirements.", "You can also search yourself and invite people to apply."], path: "/org/candidates" },
        { title: "Review applications", lines: ["Move applications through review, interview and offer.", "You can make an offer conditional on, for example, a TOPIK level. Confirm it once the student meets the condition."], path: "/org/applications" },
        { title: "Recruit with agencies", lines: ["Only agencies whose partnership you approved can apply for students.", "You can see applications, acceptances and enrollments for each agency."], path: "/org/partners" },
        { title: "Link language and degree programs", lines: ["Bundle a language course with a degree program so students can continue from one to the other."], path: "/org/pathways" }, EN_TEAM,
      ],
      faq: [EN_FEE, EN_CONTACT],
    },
    labor: {
      intro: "From registering workers to managing their departure.",
      steps: [
        EN_JOIN("Upload your business registration and labor-sending license on the verification page."),
        { title: "Register workers", lines: ["Register each worker with their own email address. They receive a 6-digit code.", "The account opens only after they enter the code and agree, within 7 days."], path: "/org/workers" },
        { title: "Track until departure", lines: ["After a worker is accepted for a job in Korea, mark the contract, training, health check, visa and departure steps.", "The worker and the company can only view the progress."], path: "/org/workers" }, EN_TEAM,
      ],
      faq: [{ q: "How many workers can we register?", a: "The free plan covers 10. Choose a plan on the billing page if you need more." }, { q: "Can a worker withdraw authorization?", a: "Yes, at any time on their applications page." }],
    },
  },
};
