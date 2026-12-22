import type { Locale } from "@/lib/i18n/config";

// 개인정보처리방침·이용약관 초안. 실제 동작(코드)에 맞춰 썼으며 법무 검토 전이다.
// 처리 방식이 바뀌면(보존 기간, 외부로 보내는 정보 등) 이 글도 함께 고친다.

export type LegalDoc = { title: string; intro: string; sections: { h: string; p: string[] }[] };
export const LEGAL_VERSION = "2026-12-22";

export const PRIVACY: Record<Locale, LegalDoc> = {
  ko: {
    title: "개인정보처리방침",
    intro: "BZCOM Co., Ltd.(이하 ‘회사’)가 K-Bridge VN 서비스에서 개인정보를 어떻게 모으고, 쓰고, 지우는지 설명합니다.",
    sections: [
      { h: "1. 모으는 정보", p: ["모든 회원: 이름, 이메일, 비밀번호(되돌릴 수 없게 변환해 저장), 사용 언어, 로그인한 기기의 브라우저 정보.", "구직자·유학생이 직접 입력하거나 올린 정보: 생년월일, 거주 지역, 전화번호, 학력, 경력, 기술, 어학 성적, 희망 조건, 비자, 재정 증빙 가능 금액, 자기소개, 자기소개 영상, 이력서, 증빙 서류(여권·잔고증명 포함), 레벨 테스트 결과.", "만 18세 미만의 유학 신청: 보호자의 이름, 이메일, 관계.", "기관 회원: 기관 정보, 사업자등록·인가 번호와 인증 서류.", "이용 중 생기는 정보: 지원·상담·일정·메시지와 첨부 파일·AI 상담 대화·알림 기록, 접속 IP(반복 시도 제한용, 하루 뒤 삭제).", "방문 통계는 날짜별 합계만 저장하고 누가 봤는지는 남기지 않습니다. 브라우저의 추적 거부 설정을 따릅니다.", "도입 문의: 기관명, 담당자 이름, 이메일, 전화번호, 문의 내용(답변이 끝나고 1년 뒤 삭제).", "이용자 의견: 내용, 보던 화면의 주소, 비회원이 적은 이메일(처리하고 1년 뒤 또는 탈퇴할 때 삭제)."] },
      { h: "2. 쓰는 목적", p: ["회원 확인과 로그인, 지원 요건 확인, 일자리·과정·유학원 추천, 지원과 상담 진행, 서류 검증, 신고 처리, 안내와 알림, 서비스 보안."] },
      { h: "3. 기관에 보이는 정보", p: ["지원하거나 상담을 신청하기 전에는 이름, 연락처, 생년월일, 거주 지역 없이 학력·경력·기술·어학 성적만 익명으로 추천과 검색에 나올 수 있습니다. 계정 설정에서 언제든 끌 수 있습니다.", "지원하거나 상담을 신청할 때 동의하면 그 기관에 프로필이 공개됩니다. 연락처는 면접 단계(유학원은 상담 수락)부터 보입니다.", "증빙 서류는 본인이 공유를 켠 것만 지원한 기관에 보입니다. 송출기관에 위임하면 그 기관은 서류 전체를 볼 수 있습니다."] },
      { h: "4. AI 처리와 국외 이전", p: ["AI 처리에 동의한 회원의 정보만 AI 추천·분석에 쓰며, 이름, 생년월일, 연락처, 거주 지역은 보내지 않습니다. AI 기능은 미국 Anthropic의 API를 사용합니다. AI 상담과 메시지 번역에서는 입력한 글이 전달됩니다.", "올린 이력서는 서버에서 글을 뽑아 이름, 연락처, 생년월일, 주소를 자동으로 지운 뒤 매칭에 쓰고, AI 처리에 동의한 경우에만 그 글을 AI로 보냅니다. 자동으로 지우는 것이라 일부 정보가 남을 수 있습니다.", "영상 자막은 회사 서버에서 만들며, 영상과 소리는 외부로 보내지 않습니다.", "한국과 베트남의 기관이 함께 이용하므로 동의한 정보가 두 나라 사이에서 전달될 수 있습니다.", "추천은 참고용이며 합격 여부는 사람이 결정합니다."] },
      { h: "5. 보관 기간", p: ["계정 정보와 프로필은 탈퇴할 때까지 보관하고, 탈퇴하면 바로 지웁니다. 백업 사본에는 최대 14일 더 남을 수 있습니다.", "AI 상담 대화는 180일 뒤 지웁니다.", "동의 기록, 처리 기록, 신고 내용, 기관의 청구 기록은 분쟁 대응과 법령상 의무를 위해 남길 수 있습니다. 이때 탈퇴한 회원의 이름과 이메일은 지웁니다."] },
      { h: "6. 회원의 권리", p: ["계정 설정에서 내 데이터를 내려받고, 익명 노출을 끄고, 탈퇴할 수 있습니다. 프로필과 추천 화면에서 정보를 고치고 AI 처리 동의를 철회할 수 있습니다.", "기관이 남긴 평가를 포함한 열람 요청과 그 밖의 문의는 아래 연락처로 받습니다."] },
      { h: "7. 안전 조치", p: ["전송 구간 암호화, 비밀번호 변환 저장, 2단계 로그인(운영자 필수), 역할별 접근 제한, 서류 열람 기록, 매일 백업."] },
      { h: "8. 문의", p: ["BZCOM Co., Ltd. · bzcomvina@gmail.com · +84 (2432) 004 887", "내용이 크게 바뀌면 시행 전에 서비스에서 알립니다."] },
    ],
  },
  vi: {
    title: "Chính sách bảo mật",
    intro: "BZCOM Co., Ltd. (“Công ty”) giải thích cách dịch vụ K-Bridge VN thu thập, sử dụng và xóa dữ liệu cá nhân.",
    sections: [
      { h: "1. Dữ liệu chúng tôi thu thập", p: ["Mọi thành viên: họ tên, email, mật khẩu (lưu ở dạng không thể khôi phục), ngôn ngữ, thông tin trình duyệt của thiết bị đã đăng nhập.", "Người tìm việc, du học sinh tự nhập hoặc tải lên: ngày sinh, nơi ở, số điện thoại, học vấn, kinh nghiệm, kỹ năng, điểm ngoại ngữ, nguyện vọng, visa, khả năng chứng minh tài chính, giới thiệu bản thân, video, CV, giấy tờ (gồm hộ chiếu, xác nhận số dư), kết quả bài kiểm tra trình độ.", "Người dưới 18 tuổi đăng ký du học: họ tên, email và quan hệ của người giám hộ.", "Tổ chức: thông tin tổ chức, số đăng ký kinh doanh, số giấy phép và giấy tờ xác minh.", "Dữ liệu phát sinh khi sử dụng: hồ sơ ứng tuyển, tư vấn, lịch hẹn, tin nhắn và tệp đính kèm, trò chuyện với AI, thông báo, địa chỉ IP (để giới hạn số lần thử, xóa sau một ngày).", "Thống kê truy cập chỉ lưu tổng số theo ngày, không ghi lại ai đã xem, và tôn trọng cài đặt không theo dõi của trình duyệt.", "Yêu cầu hợp tác: tên tổ chức, người liên hệ, email, số điện thoại và nội dung (xóa sau 1 năm kể từ khi xử lý xong).", "Góp ý: nội dung, địa chỉ trang đang xem và email do khách nhập (xóa sau 1 năm kể từ khi xử lý hoặc khi hủy tài khoản)."] },
      { h: "2. Mục đích sử dụng", p: ["Xác nhận thành viên và đăng nhập, kiểm tra điều kiện, gợi ý việc làm, chương trình học và trung tâm du học, xử lý ứng tuyển và tư vấn, xác minh giấy tờ, xử lý tố cáo, gửi thông báo, bảo mật dịch vụ."] },
      { h: "3. Tổ chức nhìn thấy gì", p: ["Trước khi bạn ứng tuyển hoặc đăng ký tư vấn, hồ sơ chỉ có thể xuất hiện ẩn danh trong gợi ý và tìm kiếm với học vấn, kinh nghiệm, kỹ năng và điểm ngoại ngữ, không có họ tên, liên hệ, ngày sinh, nơi ở. Bạn có thể tắt bất cứ lúc nào trong phần cài đặt tài khoản.", "Khi bạn đồng ý lúc ứng tuyển hoặc đăng ký tư vấn, tổ chức đó xem được hồ sơ của bạn. Thông tin liên hệ hiện từ bước phỏng vấn (với trung tâm du học: khi nhận tư vấn).", "Tổ chức bạn ứng tuyển chỉ thấy giấy tờ bạn bật chia sẻ. Nếu bạn ủy quyền cho công ty phái cử, họ xem được toàn bộ giấy tờ."] },
      { h: "4. Xử lý bằng AI và chuyển dữ liệu ra nước ngoài", p: ["Chỉ dữ liệu của thành viên đã đồng ý mới được dùng cho gợi ý và phân tích bằng AI, và không gửi họ tên, ngày sinh, liên hệ, nơi ở. Tính năng AI dùng API của Anthropic (Hoa Kỳ). Với tư vấn AI và dịch tin nhắn, nội dung bạn nhập sẽ được gửi đi.", "CV được đọc trên máy chủ, tự động xóa họ tên, liên hệ, ngày sinh, địa chỉ rồi dùng để gợi ý; nội dung đó chỉ được gửi cho AI khi bạn đã đồng ý. Vì xóa tự động nên có thể còn sót một số thông tin.", "Phụ đề video được tạo trên máy chủ của Công ty; video và âm thanh không gửi ra ngoài.", "Vì có tổ chức ở cả Hàn Quốc và Việt Nam, dữ liệu bạn đã đồng ý có thể được chuyển giữa hai nước.", "Gợi ý chỉ để tham khảo; việc tuyển chọn do con người quyết định."] },
      { h: "5. Thời gian lưu trữ", p: ["Tài khoản và hồ sơ được giữ đến khi bạn xóa tài khoản và được xóa ngay lúc đó. Bản sao lưu có thể còn tối đa 14 ngày.", "Nội dung tư vấn AI được xóa sau 180 ngày.", "Lịch sử đồng ý, nhật ký xử lý, nội dung tố cáo và hóa đơn của tổ chức có thể được giữ lại để giải quyết tranh chấp và tuân thủ pháp luật. Khi đó họ tên và email của thành viên đã xóa tài khoản được gỡ bỏ."] },
      { h: "6. Quyền của bạn", p: ["Trong phần cài đặt tài khoản, bạn có thể tải dữ liệu của mình, tắt hiển thị ẩn danh và xóa tài khoản. Trong hồ sơ và trang gợi ý, bạn có thể sửa thông tin và rút lại đồng ý xử lý bằng AI.", "Yêu cầu xem dữ liệu, kể cả đánh giá do tổ chức ghi, và các câu hỏi khác: xem liên hệ bên dưới."] },
      { h: "7. Biện pháp bảo vệ", p: ["Mã hóa đường truyền, không lưu mật khẩu gốc, đăng nhập 2 bước (bắt buộc với quản trị viên), giới hạn quyền theo vai trò, ghi lại lượt xem giấy tờ, sao lưu hằng ngày."] },
      { h: "8. Liên hệ", p: ["BZCOM Co., Ltd. · bzcomvina@gmail.com · +84 (2432) 004 887", "Khi có thay đổi lớn, chúng tôi sẽ thông báo trên dịch vụ trước ngày áp dụng."] },
    ],
  },
  en: {
    title: "Privacy policy",
    intro: "This explains how BZCOM Co., Ltd. (“the Company”) collects, uses and deletes personal data in the K-Bridge VN service.",
    sections: [
      { h: "1. What we collect", p: ["All members: name, email, password (stored in a form that cannot be reversed), language, and browser details of signed-in devices.", "Entered or uploaded by job seekers and students: date of birth, area of residence, phone number, education, experience, skills, language scores, preferences, visa, funds you can prove, introduction, introduction video, résumé, supporting documents (including passport and bank statement), and level test results.", "Study applications by people under 18: the guardian’s name, email and relationship.", "Organizations: organization details, registration and license numbers, and verification documents.", "Created as you use the service: applications, consultations, meetings, messages and attached files, AI chats, notifications, and IP address (to limit repeated attempts, deleted after a day).", "Visit statistics are kept only as daily totals, never who viewed what, and follow your browser’s Do Not Track setting.", "Inquiries from organizations: organization, contact name, email, phone and message (deleted one year after they are closed).", "Feedback: the message, the page you were on, and the email a guest enters (deleted one year after it is handled, or when you close your account)."] },
      { h: "2. Why we use it", p: ["Sign-in, eligibility checks, recommending jobs, programs and agencies, handling applications and consultations, verifying documents, handling reports, notifications, and keeping the service secure."] },
      { h: "3. What organizations see", p: ["Before you apply or request a consultation, your profile can appear only anonymously in recommendations and search: education, experience, skills and language scores, without name, contact details, date of birth or residence. You can turn this off at any time in account settings.", "When you apply or request a consultation and agree to share, that organization can see your profile. Contact details appear from the interview stage (for agencies, once they accept the consultation).", "Organizations you applied to see only the documents you chose to share. A labor-sending agent you authorize can see all of your documents."] },
      { h: "4. AI processing and transfers abroad", p: ["Only members who agreed to AI processing are included in AI recommendations and analysis, and we do not send names, dates of birth, contact details or residence. AI features use the API of Anthropic in the United States. In AI chat and message translation, the text you enter is sent.", "Résumés are read on our server. Your name, contact details, date of birth and address are removed automatically, and the remaining text is used for matching. It is sent to the AI only if you agreed to AI processing. Because removal is automatic, some details may remain.", "Video captions are made on the Company’s own server; video and audio are not sent outside.", "Organizations in both Korea and Vietnam use the service, so data you agreed to share may move between the two countries.", "Recommendations are for reference. People make the final decisions."] },
      { h: "5. How long we keep it", p: ["Account and profile data is kept until you delete your account, and is deleted at that time. Backup copies may remain for up to 14 more days.", "AI chats are deleted after 180 days.", "Consent records, processing logs, reports and organizations’ billing records may be kept to handle disputes and meet legal duties. The name and email of a deleted member are removed from them."] },
      { h: "6. Your rights", p: ["In account settings you can download your data, turn off anonymous listing and delete your account. In your profile and the recommendations page you can correct your details and withdraw consent to AI processing.", "Send access requests, including for evaluations written by organizations, and any other questions to the contact below."] },
      { h: "7. Safeguards", p: ["Encrypted connections, no plain-text passwords, two-step sign-in (required for administrators), access limited by role, a log of document views, and daily backups."] },
      { h: "8. Contact", p: ["BZCOM Co., Ltd. · bzcomvina@gmail.com · +84 (2432) 004 887", "We will announce major changes in the service before they take effect."] },
    ],
  },
};

export const TERMS: Record<Locale, LegalDoc> = {
  ko: {
    title: "이용약관",
    intro: "K-Bridge VN(이하 ‘서비스’)은 베트남의 구직자·유학 희망자와 기업, 유학원, 대학, 송출기관을 연결합니다. 가입하면 이 약관에 동의하는 것으로 봅니다.",
    sections: [
      { h: "1. 서비스의 역할", p: ["서비스는 정보를 제공하고 서로 연결하는 역할을 합니다. 채용, 입학, 비자 발급을 보장하지 않으며, 근로계약과 상담계약은 당사자끼리 맺습니다.", "AI 추천과 상담, 자체 레벨 테스트 결과는 참고용입니다."] },
      { h: "2. 회원", p: ["정확한 정보를 입력하고 계정을 직접 관리해야 합니다. 다른 사람의 계정이나 서류를 쓰면 안 됩니다.", "만 18세 미만은 대학 지원과 유학원 상담 신청에 보호자 동의가 필요합니다.", "기관은 운영자의 인증을 받은 뒤 공고를 게시할 수 있습니다."] },
      { h: "3. 비용", p: ["구직자와 유학생은 서비스를 무료로 이용합니다. 기관은 구직자에게 보증금이나 알선료를 요구할 수 없습니다.", "유학원 수수료는 서비스 등록 때 공개해야 합니다. 기관의 요금과 수수료는 정산 화면에 표시됩니다."] },
      { h: "4. 금지 행위", p: ["허위 정보, 차별적인 모집 조건, E-9 비자의 민간 알선, 괴롭힘, 스팸, 후보자 정보를 채용·입학·상담 이외의 목적으로 쓰는 행위.", "위반하면 게시물을 내리거나 이용을 정지할 수 있습니다. 사유는 해당 회원에게 알립니다."] },
      { h: "5. 탈퇴", p: ["계정 설정에서 언제든 탈퇴할 수 있습니다. 기관 대표는 진행 중인 지원·상담과 미납 청구서를 정리한 뒤 탈퇴할 수 있습니다."] },
      { h: "6. 책임", p: ["회사는 고의나 과실로 회원에게 손해를 끼친 경우 관련 법령에 따라 책임을 집니다. 회원이나 기관이 입력한 정보의 정확성은 입력한 쪽이 책임집니다."] },
      { h: "7. 약관 변경과 문의", p: ["중요한 내용이 바뀌면 시행 전에 알립니다.", "BZCOM Co., Ltd. · bzcomvina@gmail.com · +84 (2432) 004 887"] },
    ],
  },
  vi: {
    title: "Điều khoản sử dụng",
    intro: "K-Bridge VN (“Dịch vụ”) kết nối người tìm việc và người muốn du học tại Việt Nam với doanh nghiệp, trung tâm du học, trường đại học và công ty phái cử. Khi đăng ký, bạn đồng ý với các điều khoản này.",
    sections: [
      { h: "1. Vai trò của Dịch vụ", p: ["Dịch vụ cung cấp thông tin và kết nối các bên. Dịch vụ không bảo đảm việc tuyển dụng, nhập học hay cấp visa; hợp đồng lao động và hợp đồng tư vấn do các bên tự ký kết.", "Gợi ý, tư vấn của AI và kết quả bài kiểm tra trình độ chỉ để tham khảo."] },
      { h: "2. Thành viên", p: ["Bạn cần nhập thông tin chính xác và tự quản lý tài khoản. Không được dùng tài khoản hay giấy tờ của người khác.", "Người dưới 18 tuổi cần người giám hộ đồng ý trước khi nộp hồ sơ vào trường hoặc đăng ký tư vấn du học.", "Tổ chức chỉ được đăng tin sau khi được xác minh."] },
      { h: "3. Chi phí", p: ["Người tìm việc và du học sinh sử dụng Dịch vụ miễn phí. Tổ chức không được yêu cầu người tìm việc trả tiền đặt cọc hay phí môi giới.", "Trung tâm du học phải công khai phí khi đăng dịch vụ. Phí dành cho tổ chức hiển thị trong trang thanh toán."] },
      { h: "4. Hành vi bị cấm", p: ["Thông tin sai sự thật, điều kiện tuyển phân biệt đối xử, môi giới tư nhân visa E-9, quấy rối, spam, dùng thông tin ứng viên ngoài mục đích tuyển dụng, tuyển sinh, tư vấn.", "Nếu vi phạm, chúng tôi có thể gỡ bài đăng hoặc khóa tài khoản và sẽ thông báo lý do cho thành viên đó."] },
      { h: "5. Xóa tài khoản", p: ["Bạn có thể xóa tài khoản bất cứ lúc nào trong phần cài đặt tài khoản. Chủ tổ chức cần hoàn tất các hồ sơ, tư vấn đang xử lý và hóa đơn chưa thanh toán trước."] },
      { h: "6. Trách nhiệm", p: ["Công ty chịu trách nhiệm theo pháp luật nếu cố ý hoặc do lỗi gây thiệt hại cho thành viên. Bên nhập thông tin chịu trách nhiệm về tính chính xác của thông tin đó."] },
      { h: "7. Thay đổi và liên hệ", p: ["Chúng tôi sẽ thông báo trước khi áp dụng thay đổi quan trọng.", "BZCOM Co., Ltd. · bzcomvina@gmail.com · +84 (2432) 004 887"] },
    ],
  },
  en: {
    title: "Terms of use",
    intro: "K-Bridge VN (“the Service”) connects job seekers and prospective students in Vietnam with companies, study-abroad agencies, universities and labor-sending agents. By signing up you agree to these terms.",
    sections: [
      { h: "1. What the Service does", p: ["The Service provides information and connects people. It does not guarantee employment, admission or a visa. Employment and consulting contracts are made between the parties themselves.", "AI recommendations, AI chat and the level test are for reference only."] },
      { h: "2. Members", p: ["Enter accurate information and look after your own account. Do not use another person’s account or documents.", "People under 18 need a guardian’s consent before applying to a university or requesting an agency consultation.", "Organizations can publish postings only after they are verified."] },
      { h: "3. Costs", p: ["Job seekers and students use the Service for free. Organizations must not ask job seekers for deposits or placement fees.", "Agencies must publish their fees when they list a service. Charges to organizations are shown on the billing page."] },
      { h: "4. Not allowed", p: ["False information, discriminatory requirements, private brokering of E-9 visas, harassment, spam, and using candidate data for anything other than hiring, admission or consulting.", "We may take down posts or suspend accounts for violations, and will tell the member why."] },
      { h: "5. Leaving", p: ["You can delete your account at any time in account settings. The owner of an organization must first finish open applications and consultations and settle unpaid invoices."] },
      { h: "6. Liability", p: ["The Company is liable under applicable law for damage it causes to members intentionally or by negligence. Whoever enters information is responsible for its accuracy."] },
      { h: "7. Changes and contact", p: ["We will announce important changes before they take effect.", "BZCOM Co., Ltd. · bzcomvina@gmail.com · +84 (2432) 004 887"] },
    ],
  },
};
