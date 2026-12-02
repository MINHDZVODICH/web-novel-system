> **Áp dụng vào đồ án NovelVerse:** nội dung 10 mô-đun bên dưới được giữ làm tài liệu học tập. Thiết kế triển khai hiện hành nằm ở [ARCHITECTURE.md](ARCHITECTURE.md), [DATABASE.md](DATABASE.md), [API_SPEC.md](API_SPEC.md) và [DEPLOYMENT.md](DEPLOYMENT.md).
>
> **Phân biệt giáo trình và triển khai:** ví dụ giá, Free Tier, support plans, engine versions và khả năng đặt dịch vụ phản ánh bối cảnh học phần, cần kiểm tra lại theo tài khoản/region/thời điểm. Không lấy các con số ở đây làm cam kết chi phí. Mọi trao đổi dữ liệu cùng region không mặc nhiên miễn phí; NAT, cross-AZ, endpoints và requests có thể phát sinh phí.
>
> **Mục tiêu đã chọn:** ưu tiên độ phủ AWS cho đồ án, dùng kiến trúc chính cộng các lab có kiểm chứng; EKS/Beanstalk/Aurora/DAX/NLB là lựa chọn thực hành riêng. Direct Connect/Snow/hybrid chưa có điều kiện thì ghi rõ thiết kế, không ghi đã triển khai. Framework/Region/AZ/AMI không được đếm như các managed service độc lập.

---

# TÀI LIỆU TÓM TẮT TOÀN DIỆN 10 BÀI GIẢNG AWS ACADEMY CLOUD FOUNDATIONS

> **Mục đích:** Tài liệu học tập, tổng hợp kiến thức chuyên sâu và ôn thi chứng chỉ quốc tế AWS (AWS Certified Cloud Practitioner CLF-C01 / CLF-C02 & AWS Solutions Architect Associate).
> **Cấu trúc tài liệu:** Gồm đúng 10 Phần chi tiết tương ứng với toàn bộ 10 Slide bài giảng (Module 1 đến Module 10). Mỗi phần tổng hợp mục tiêu học phần, nội dung lý thuyết trọng tâm, các bảng so sánh chuẩn xác, kiến trúc cốt lõi và danh mục chi tiết tất cả các dịch vụ AWS liên quan kèm chức năng, đặc điểm và trường hợp sử dụng (Use Cases). Cuối tài liệu là Bảng ma trận tổng hợp dịch vụ AWS theo phân nhóm.

---

## MỤC LỤC TỔNG QUAN

1. [Phần 1: Mô-đun 1 - Tổng quan về Khái niệm Điện toán Đám mây (Cloud Concepts Overview)](#phần-1-mô-đun-1---tổng-quan-về-khái-niệm-điện-toán-đám-mây)
2. [Phần 2: Mô-đun 2 - Kinh tế học Đám mây và Thanh toán (Cloud Economics and Billing)](#phần-2-mô-đun-2---kinh-tế-học-đám-mây-và-thanh-toán)
3. [Phần 3: Mô-đun 3 - Cơ sở Hạ tầng Toàn cầu AWS (AWS Global Infrastructure Overview)](#phần-3-mô-đun-3---cơ-sở-hạ-tầng-toàn-cầu-aws)
4. [Phần 4: Mô-đun 4 - Bảo mật Đám mây AWS (AWS Cloud Security)](#phần-4-mô-đun-4---bảo-mật-đám-mây-aws)
5. [Phần 5: Mô-đun 5 - Mạng và Phân phối Nội dung (Networking and Content Delivery)](#phần-5-mô-đun-5---mạng-và-phân-phối-nội-dung)
6. [Phần 6: Mô-đun 6 - Dịch vụ Tính toán (Compute Services)](#phần-6-mô-đun-6---dịch-vụ-tính-toán)
7. [Phần 7: Mô-đun 7 - Dịch vụ Lưu trữ (Storage Services)](#phần-7-mô-đun-7---dịch-vụ-lưu-trữ)
8. [Phần 8: Mô-đun 8 - Dịch vụ Cơ sở Dữ liệu (Database Services)](#phần-8-mô-đun-8---dịch-vụ-cơ-sở-dữ-liệu)
9. [Phần 9: Mô-đun 9 - Kiến trúc Đám mây (Cloud Architecture & Well-Architected Framework)](#phần-9-mô-đun-9---kiến-trúc-đám-mây)
10. [Phần 10: Mô-đun 10 - Tự động Mở rộng và Giám sát (Automatic Scaling and Monitoring)](#phần-10-mô-đun-10---tự-động-mở-rộng-và-giám-sát)
11. [BẢNG TỔNG KẾT MA TRẬN CÁC DỊCH VỤ AWS THEO NHÓM](#bảng-tổng-kết-ma-trận-các-dịch-vụ-aws-theo-nhóm)

---


## PHẦN 1: MÔ-ĐUN 1 - TỔNG QUAN VỀ KHÁI NIỆM ĐIỆN TOÁN ĐÁM MÂY
*(Module 1: Cloud Concepts Overview)*

### 1. Mục tiêu học phần (Module Objectives)
* Định nghĩa rõ ràng khái niệm điện toán đám mây và sự khác biệt với hạ tầng CNTT truyền thống.
* Phân biệt và so sánh 3 mô hình dịch vụ đám mây: **IaaS**, **PaaS**, **SaaS**.
* Phân biệt 3 mô hình triển khai đám mây: **Cloud (All-in Cloud / Public)**, **Hybrid Cloud**, **On-premises (Private Cloud)**.
* Nắm vững **6 lợi ích cốt lõi** của điện toán đám mây theo tiêu chuẩn AWS.
* Hiểu rõ 3 cách thức giao tiếp và tương tác với AWS: **Management Console**, **AWS CLI**, **AWS SDKs**.
* Nhận diện Khung chuyển dịch đám mây của AWS (**AWS Cloud Adoption Framework - AWS CAF**) cùng 6 góc nhìn (*Perspectives*).

---

### 2. Nội dung chi tiết trọng tâm (Detailed Breakdown)

#### A. Khái niệm Điện toán Đám mây (What is Cloud Computing?)
* **Định nghĩa của AWS:** Điện toán đám mây là việc phân phối các tài nguyên công nghệ thông tin (CNTT) theo nhu cầu (*on-demand delivery*) thông qua mạng Internet với chính sách định giá trả theo mức sử dụng (*pay-as-you-go pricing*).
* Thay vì phải dự toán chi phí, mua sắm, sở hữu và tự duy trì các trung tâm dữ liệu và máy chủ vật lý, người dùng có thể thuê năng lực tính toán (*compute power*), dung lượng lưu trữ (*storage*), cơ sở dữ liệu (*databases*) và các dịch vụ khác từ nhà cung cấp dịch vụ đám mây như AWS ngay khi có nhu cầu.

#### B. Ba mô hình dịch vụ đám mây (Cloud Service Models)
1. **Hạ tầng dưới dạng Dịch vụ (Infrastructure as a Service - IaaS):**
   * Cung cấp các khối tài nguyên nền tảng cơ bản nhất gồm: mạng ảo (*networking*), máy tính ảo hoặc phần cứng chuyên dụng (*compute*), và không gian lưu trữ dữ liệu (*storage*).
   * Đem lại mức độ kiểm soát cao nhất và độ linh hoạt quản trị tối đa cho người dùng đối với hạ tầng CNTT.
   * *Ví dụ:* Amazon Elastic Compute Cloud (Amazon EC2), Amazon VPC.
2. **Nền tảng dưới dạng Dịch vụ (Platform as a Service - PaaS):**
   * Loại bỏ nhu cầu quản lý hạ tầng phần cứng bên dưới (máy chủ vật lý, hệ điều hành, cài đặt bản vá, cấu hình runtime).
   * Giúp lập trình viên chỉ cần tập trung vào việc viết mã, triển khai và quản lý ứng dụng cũng như dữ liệu.
   * *Ví dụ:* AWS Elastic Beanstalk, AWS Lambda.
3. **Phần mềm dưới dạng Dịch vụ (Software as a Service - SaaS):**
   * Cung cấp một sản phẩm phần mềm hoàn chỉnh được nhà cung cấp dịch vụ vận hành và quản lý trọn gói từ đầu đến cuối.
   * Người dùng cuối chỉ việc sử dụng ứng dụng thông qua trình duyệt hoặc client mà không cần lo lắng về bảo trì hay quản lý hạ tầng.
   * *Ví dụ:* Microsoft Office 365, Google Workspace, Salesforce, các dịch vụ webmail.

| Tiêu chí so sánh | IaaS | PaaS | SaaS |
| :--- | :--- | :--- | :--- |
| **Phần cứng & Ảo hóa** | AWS quản lý | AWS quản lý | AWS quản lý |
| **Hệ điều hành & Runtime** | Khách hàng quản lý | AWS quản lý | AWS quản lý |
| **Ứng dụng & Dữ liệu** | Khách hàng quản lý | Khách hàng quản lý | AWS quản lý |
| **Mức độ kiểm soát** | Cao nhất | Trung bình | Thấp nhất |
| **Đối tượng sử dụng** | Quản trị viên hệ thống, Kỹ sư DevOps | Lập trình viên phần mềm | Người dùng cuối |

#### C. Ba mô hình triển khai đám mây (Cloud Deployment Models)
1. **Đám mây hoàn toàn (All-in Cloud / Public Cloud):** Toàn bộ ứng dụng, dịch vụ và dữ liệu được xây dựng, triển khai và vận hành hoàn toàn trên môi trường đám mây AWS.
2. **Đám mây lai (Hybrid Cloud):** Kết nối hạ tầng trung tâm dữ liệu tại chỗ (*On-premises*) với tài nguyên trên đám mây AWS, cho phép di chuyển dữ liệu và ứng dụng linh hoạt giữa hai môi trường (thường dùng AWS Direct Connect hoặc VPN).
3. **Tại chỗ / Đám mây riêng (On-premises / Private Cloud):** Triển khai tài nguyên tại trung tâm dữ liệu nội bộ bằng các công nghệ ảo hóa và quản lý tài nguyên riêng, phù hợp với các đơn vị có yêu cầu bảo mật cô lập vật lý tuyệt đối.

#### D. Sáu ưu điểm lớn của điện toán đám mây AWS (6 Advantages of Cloud Computing)
1. **Đổi chi phí đầu tư vốn (CapEx) thành chi phí biến đổi (OpEx) (*Trade capital expense for variable expense*):** Thay vì bỏ ra hàng trăm nghìn USD mua máy chủ trước khi biết ứng dụng có thành công hay không, bạn chỉ trả tiền cho lượng tài nguyên máy tính thực tế tiêu thụ.
2. **Hưởng lợi từ tính kinh tế theo quy mô lớn (*Benefit from massive economies of scale*):** Hàng trăm nghìn khách hàng cùng sử dụng dịch vụ giúp AWS đạt quy mô kinh tế khổng lồ, từ đó liên tục giảm đơn giá dịch vụ cho khách hàng.
3. **Ngừng việc phỏng đoán dung lượng (*Stop guessing capacity*):** Không còn tình trạng lãng phí tài nguyên khi mua máy chủ quá lớn hoặc sập hệ thống khi nhu cầu người dùng tăng đột biến. Hệ thống có thể tự động mở rộng (*scale out*) hoặc thu hẹp (*scale in*) tức thì.
4. **Tăng tốc độ và sự linh hoạt (*Increase speed and agility*):** Việc cấp phát tài nguyên mới chỉ mất vài cú nhấp chuột hoặc vài giây/phút thay vì mất hàng tuần hay hàng tháng để đặt hàng và lắp đặt phần cứng.
5. **Ngừng chi tiêu tiền để vận hành và duy trì trung tâm dữ liệu (*Stop spending money running and maintaining data centers*):** Doanh nghiệp tập trung vào giá trị kinh doanh cốt lõi thay vì chi trả cho điện năng, điều hòa làm mát, thuê mặt bằng và bảo vệ trung tâm dữ liệu.
6. **Triển khai toàn cầu trong vài phút (*Go global in minutes*):** Dễ dàng triển khai ứng dụng tới nhiều khu vực địa lý trên toàn cầu chỉ bằng một vài thao tác, đem lại độ trễ thấp nhất cho người dùng quốc tế.

#### E. Các phương thức tương tác với AWS (Ways to Interact with AWS)
* **AWS Management Console:** Giao diện đồ họa nền web trực quan, thân thiện, bảo mật bằng MFA, thích hợp để học tập, giám sát và cấu hình nhanh tài nguyên.
* **AWS Command Line Interface (AWS CLI):** Bộ công cụ dòng lệnh đồng nhất để điều khiển các dịch vụ AWS thông qua terminal/powershell, hỗ trợ viết script tự động hóa hạ tầng mạnh mẽ.
* **Software Development Kits (SDKs):** Thư viện API lập trình cho nhiều ngôn ngữ phổ biến (Java, Python/Boto3, Node.js, C#, Go, PHP, Ruby) giúp nhúng dịch vụ AWS vào mã nguồn ứng dụng.

#### F. Khung chuyển dịch đám mây AWS (AWS Cloud Adoption Framework - AWS CAF)
AWS CAF hướng dẫn các tổ chức xây dựng kế hoạch chuyển đổi số toàn diện thông qua 6 góc nhìn (*Perspectives*), chia thành 2 nhóm năng lực:
* **Nhóm Năng lực Kinh doanh (Business Capabilities):**
  1. *Business Perspective (Kinh doanh):* Đảm bảo các giải pháp đám mây phù hợp với mục tiêu và chiến lược kinh doanh.
  2. *People Perspective (Con người):* Quản lý sự thay đổi văn hóa, đánh giá kỹ năng và tổ chức đào tạo nhân sự.
  3. *Governance Perspective (Quản trị):* Điều chỉnh quản trị CNTT, quản lý danh mục đầu tư và kiểm soát rủi ro doanh nghiệp.
* **Nhóm Năng lực Kỹ thuật (Technical Capabilities):**
  4. *Platform Perspective (Nền tảng):* Thiết kế kiến trúc hạ tầng, mô hình hóa giải pháp và hiện đại hóa ứng dụng.
  5. *Security Perspective (Bảo mật):* Đảm bảo kiến trúc đáp ứng các tiêu chuẩn bảo mật, quyền riêng tư và tuân thủ pháp lý.
  6. *Operations Perspective (Vận hành):* Xây dựng quy trình vận hành, giám sát và khôi phục hệ thống hàng ngày.

---

### 3. Danh mục các dịch vụ & công cụ AWS trong Mô-đun 1
| Tên Dịch vụ / Công cụ | Phân nhóm | Chức năng cốt lõi | Đặc điểm nổi bật & Trường hợp sử dụng |
| :--- | :--- | :--- | :--- |
| **AWS Management Console** | Quản lý & Quản trị | Giao diện web quản trị toàn bộ tài nguyên AWS | Trực quan, tích hợp trình duyệt dòng lệnh AWS CloudShell |
| **AWS Command Line Interface (CLI)** | Công cụ lập trình viên | Bộ công cụ lệnh điều khiển API AWS | Dùng để viết kịch bản (bash/powershell) tự động hóa tác vụ lặp lại |
| **AWS Software Development Kits (SDKs)** | Công cụ lập trình viên | Thư viện kết nối dịch vụ AWS cho các ngôn ngữ code | Giúp code ứng dụng gọi trực tiếp các dịch vụ như S3, DynamoDB, SQS |
| **AWS Cloud Adoption Framework (CAF)** | Khung hướng dẫn | Khung định hướng chuyển đổi đám mây | Định hình lộ trình chuyển đổi số toàn diện theo 6 góc nhìn |

---

### 4. Điểm cốt lõi cần ghi nhớ (Key Takeaways)
* **Định nghĩa cốt lõi:** Điện toán đám mây là phân phối tài nguyên CNTT theo nhu cầu qua Internet với giá trả theo mức sử dụng.
* **IaaS vs PaaS vs SaaS:** IaaS kiểm soát cao nhất (khách quản lý OS và App); PaaS tập trung vào code; SaaS dùng trực tiếp phần mềm trọn gói.
* **6 Lợi ích cốt lõi:** Nhớ rõ các cụm từ CapEx -> OpEx, Economies of scale, Stop guessing capacity, Agility, Stop running data centers, Go global in minutes.
* **AWS CAF:** 6 góc nhìn gồm 3 góc nhìn kinh doanh (Business, People, Governance) và 3 góc nhìn kỹ thuật (Platform, Security, Operations).

---


## PHẦN 2: MÔ-ĐUN 2 - KINH TẾ HỌC ĐÁM MÂY VÀ THANH TOÁN
*(Module 2: Cloud Economics and Billing)*

### 1. Mục tiêu học phần (Module Objectives)
* Giải thích triết lý định giá linh hoạt của AWS và 3 yếu tố cơ bản quyết định chi phí.
* Phân tích khái niệm Tổng chi phí sở hữu (**Total Cost of Ownership - TCO**) và so sánh giữa trung tâm dữ liệu tại chỗ với AWS.
* Sử dụng công cụ **AWS Pricing Calculator** để mô hình hóa và ước tính chi phí trước khi triển khai.
* Hiểu cách tổ chức cấu trúc tài khoản và quản lý thanh toán tập trung bằng **AWS Organizations**.
* Khai thác hiệu quả bộ công cụ thanh toán: **Billing Dashboard**, **Cost Explorer**, **AWS Budgets**, **Cost and Usage Report (CUR)**.
* Phân biệt rõ quyền lợi, chi phí và thời gian phản hồi sự cố của **4 gói hỗ trợ kỹ thuật AWS (AWS Support Plans)**.

---

### 2. Nội dung chi tiết trọng tâm (Detailed Breakdown)

#### A. Triết lý và Các yếu tố quyết định chi phí trên AWS
* **Ba yếu tố cơ bản quyết định chi phí (Three fundamental drivers of cost):**
  1. **Tính toán (Compute):** Tính phí theo thời gian chạy thực tế của máy chủ (tính theo giây hoặc giờ) và loại phiên bản (*Instance Type*).
  2. **Lưu trữ (Storage):** Tính phí theo dung lượng lưu trữ thực tế cấp phát (thường tính theo đơn vị GB/tháng).
  3. **Truyền dữ liệu (Data Transfer):** Dữ liệu truyền ra ngoài Internet (*Outbound Data Transfer*) được cộng dồn và tính phí theo GB. Dữ liệu truyền vào (*Inbound Data Transfer*) và dữ liệu truyền giữa các dịch vụ trong cùng một AWS Region hầu như **hoàn toàn miễn phí**.
* **Bốn trụ cột trong chính sách định giá:**
  * *Trả phí cho những gì bạn sử dụng (Pay as you go):* Không yêu cầu hợp đồng dài hạn hay chi phí cam kết ban đầu, dùng bao nhiêu trả bấy nhiêu, tắt tài nguyên là ngừng tính phí.
  * *Trả ít hơn khi đặt trước (Pay less when you reserve):* Đầu tư vào **Reserved Instances (RI)** thời hạn 1 năm hoặc 3 năm giúp tiết kiệm tới **75%** so với giá On-Demand thông thường. Ba phương thức thanh toán:
    * *All Upfront (AURI):* Trả trước toàn bộ 100% -> Nhận mức chiết khấu cao nhất.
    * *Partial Upfront (PURI):* Trả trước một phần -> Chiết khấu trung bình.
    * *No Upfront (NURI):* Không trả trước đồng nào -> Chiết khấu thấp hơn nhưng không tốn vốn ban đầu.
  * *Trả ít hơn nữa khi sử dụng nhiều hơn (Pay even less per unit by using more):* Hưởng chiết khấu theo khối lượng sử dụng (*Tiered Pricing*). Ví dụ: Dung lượng lưu trữ trên Amazon S3 càng lớn thì đơn giá mỗi GB càng giảm dần.
  * *Trả ít hơn nữa khi AWS phát triển (Pay even less as AWS grows):* Quy mô của AWS ngày càng lớn giúp tối ưu chi phí vận hành, AWS chủ động chuyển phần tiết kiệm này cho khách hàng thông qua việc liên tục hạ giá dịch vụ.
* **Định giá tùy chỉnh (Custom pricing):** Áp dụng cho các dự án quy mô rất lớn của doanh nghiệp có yêu cầu kiến trúc đặc thù.

#### B. Bậc miễn phí của AWS (AWS Free Tier)
Giúp khách hàng mới làm quen và thử nghiệm dịch vụ miễn phí. Gồm 3 hình thức:
1. **Miễn phí 12 tháng (12-Month Free):** Áp dụng trong 12 tháng kể từ ngày mở tài khoản (ví dụ: 750 giờ EC2 Linux t2.micro/t3.micro mỗi tháng; 5 GB lưu trữ S3 Standard; 750 giờ RDS single-AZ db.t2.micro/db.t3.micro).
2. **Luôn luôn miễn phí (Always Free):** Áp dụng vĩnh viễn cho tất cả tài khoản (ví dụ: 1.000.000 lượt gọi AWS Lambda miễn phí mỗi tháng; 25 GB lưu trữ Amazon DynamoDB; 10 chỉ số tùy chỉnh Amazon CloudWatch).
3. **Dùng thử ngắn hạn (Trials):** Cho phép dùng thử một dịch vụ cụ thể trong một khoảng thời gian nhất định (ví dụ 30 ngày Amazon Inspector).
* **Các dịch vụ không tính phí khởi tạo/cấu hình (chỉ trả phí cho tài nguyên chúng tạo ra):** Amazon VPC, AWS Elastic Beanstalk, Auto Scaling, AWS CloudFormation, AWS IAM.

#### C. Tổng chi phí sở hữu (Total Cost of Ownership - TCO)
* **Khái niệm TCO:** Là một ước tính tài chính giúp đo lường toàn bộ chi phí trực tiếp và gián tiếp của việc sở hữu và vận hành một hệ thống CNTT trong suốt vòng đời của nó.
* **4 nhóm chi phí trung tâm dữ liệu tại chỗ (On-premises) khi so sánh TCO:**
  1. *Chi phí máy chủ vật lý (Server costs):* Phần cứng máy chủ, tủ rack, hệ thống phân phối nguồn (PDU), switch top-of-rack (TOR), chi phí bảo trì phần cứng.
  2. *Chi phí lưu trữ (Storage costs):* Mảng đĩa SAN/NAS, bộ điều khiển lưu trữ, chi phí mở rộng dung lượng dự phòng.
  3. *Chi phí mạng (Network costs):* Bộ định tuyến, bộ chuyển mạch, kết nối Internet leased-line, tường lửa phần cứng.
  4. *Chi phí nhân sự & cơ sở hạ tầng (IT admin & Facilities):* Lương kỹ sư quản trị hệ thống, tiền điện làm mát, điện vận hành máy chủ 24/7, thuê diện tích mặt sàn phòng server, bảo vệ an ninh vật lý.
* **Lợi ích TCO trên AWS (Nghiên cứu Delaware North):** Tiết kiệm đến **96%** chi phí hạ tầng mỗi năm, tiết kiệm dòng tiền **$159,913** trong 3 năm, rút ngắn thời gian cấp phát dịch vụ từ vài tháng xuống vài phút.

#### D. Công cụ lập ước tính chi phí: AWS Pricing Calculator
* Công cụ trực tuyến trực quan tại `calculator.aws` thay thế cho công cụ Simple Monthly Calculator cũ.
* Cho phép mô hình hóa giải pháp kiến trúc, lựa chọn các dịch vụ dự kiến sử dụng (EC2, S3, RDS, EBS...), tính toán tổng chi phí trả trước, chi phí định kỳ hàng tháng và tổng chi phí trong 12 tháng đầu.

#### E. Quản lý đa tài khoản với AWS Organizations
* **Mục đích:** Quản lý tập trung, áp dụng chính sách bảo mật đồng nhất và hợp nhất thanh toán cho nhiều tài khoản AWS trong doanh nghiệp.
* **Cấu trúc phân cấp:**
  * *Tài khoản gốc (Root):* Vị trí cao nhất trong tổ chức.
  * *Đơn vị tổ chức (Organizational Units - OUs):* Các nhóm tài khoản logic (ví dụ: OU-Phát triển, OU-Kiểm thử, OU-Sản xuất). Các OU có thể lồng nhau.
  * *Tài khoản quản lý (Management Account):* Tài khoản tạo ra Organization, chịu trách nhiệm thanh toán hóa đơn chung.
  * *Tài khoản thành viên (Member Accounts):* Các tài khoản con trực thuộc.
* **Chính sách kiểm soát dịch vụ (Service Control Policies - SCPs):** Chính sách dạng JSON đặt ra ranh giới quyền hạn tối đa (*permission boundaries*) cho các tài khoản thành viên hoặc toàn bộ OU. Kể cả tài khoản Root của tài khoản con cũng không thể vượt qua giới hạn của SCP.
* **Hóa đơn hợp nhất (Consolidated Billing):**
  * Nhận **một hóa đơn tổng duy nhất** cho toàn bộ các tài khoản trong tổ chức.
  * **Cộng dồn khối lượng sử dụng:** Tổng hợp dung lượng của tất cả tài khoản con để đạt các bậc giá chiết khấu rẻ hơn (ví dụ bậc giá lưu trữ S3).
  * **Chia sẻ Reserved Instances (RI):** Năng lực tính toán của các gói Reserved Instance hoặc Savings Plans mua ở một tài khoản có thể được áp dụng tự động cho tài khoản khác trong cùng Organization để tối ưu chi phí.

#### F. Bộ công cụ AWS Billing and Cost Management
1. **AWS Billing Dashboard:** Bảng điều khiển trực quan theo dõi số dư chi tiêu, chi phí từ đầu tháng (*Month-to-Date*), dự báo chi phí cuối tháng và biểu đồ tỷ trọng chi phí theo từng dịch vụ.
2. **AWS Bills:** Xem hóa đơn chi tiết từng tháng, phân rã theo dịch vụ, khu vực và từng tài khoản thành viên.
3. **AWS Cost Explorer:**
   * Công cụ trực quan hóa xu hướng chi phí và mức sử dụng quá khứ (tối đa 12 tháng) và dự báo tương lai (tối đa 12 tháng).
   * Lọc và phân nhóm dữ liệu chi phí theo Dịch vụ, Region, Thẻ phân bổ chi phí (*Cost Allocation Tags*).
   * Cung cấp khuyến nghị tối ưu chi phí (mua Reserved Instances hoặc Savings Plans).
4. **AWS Budgets:**
   * Thiết lập các kế hoạch ngân sách tùy chỉnh (Cost budget, Usage budget, RI/Savings Plans coverage budget).
   * Tự động gửi cảnh báo qua email hoặc tin nhắn SMS (qua Amazon SNS) khi chi phí thực tế hoặc chi phí dự báo vượt quá ngưỡng định trước (ví dụ: đạt 85% ngân sách).
5. **AWS Cost and Usage Report (CUR):**
   * Báo cáo toàn diện nhất về dữ liệu sử dụng chi tiết tới từng giờ hoặc từng ngày.
   * Xuất tự động định dạng CSV/Parquet vào bucket Amazon S3, có thể tích hợp với **Amazon Athena** để chạy truy vấn phân tích SQL chuyên sâu hoặc hiển thị lên **Amazon QuickSight**.

#### G. Bốn gói hỗ trợ kỹ thuật AWS (AWS Support Plans)

| Tiêu chí | Basic Support | Developer Support | Business Support | Enterprise Support |
| :--- | :--- | :--- | :--- | :--- |
| **Giá cả** | Miễn phí | Từ $29/tháng (hoặc 3% chi phí hàng tháng) | Từ $100/tháng (hoặc thang % chi phí) | Từ $15,000/tháng (hoặc thang % chi phí) |
| **Trường hợp sử dụng** | Mọi khách hàng AWS | Học tập, thử nghiệm và phát triển ứng dụng | Môi trường sản xuất thực tế (*Production*) | Môi trường tối quan trọng (*Mission-critical*) |
| **Kênh liên hệ** | Diễn đàn AWS, tài liệu | Email qua Web/Console trong giờ làm việc (1 người liên hệ) | Email, Chat, Điện thoại 24/7 (Không giới hạn người gọi) | Email, Chat, Điện thoại 24/7 (Không giới hạn người gọi) |
| **Thời gian phản hồi sự cố** | Không hỗ trợ kỹ thuật trực tiếp | • Hỏi đáp thông thường: < 24h<br>• Lỗi hệ thống: < 12h | • Hệ thống suy giảm: < 4h<br>• **Sập hệ thống Production: < 1h** | • Sập hệ thống Production: < 1h<br>• **Sập hệ thống tối quan trọng: < 15 phút** |
| **AWS Trusted Advisor** | 7 mục kiểm tra cốt lõi | 7 mục kiểm tra cốt lõi | **Toàn bộ các hạng mục kiểm tra** | **Toàn bộ các hạng mục kiểm tra** |
| **Nhân sự chuyên trách** | Không | Không | Không | **Technical Account Manager (TAM)** & **Support Concierge** |

---

### 3. Danh mục các dịch vụ & công cụ AWS trong Mô-đun 2
| Tên Dịch vụ / Công cụ | Phân nhóm | Chức năng cốt lõi | Đặc điểm nổi bật & Trường hợp sử dụng |
| :--- | :--- | :--- | :--- |
| **AWS Pricing Calculator** | Quản lý chi phí | Ước tính chi phí kiến trúc trên đám mây | Lập dự toán ngân sách trước khi bắt đầu dự án |
| **AWS Organizations** | Quản lý & Quản trị | Quản lý tập trung nhiều tài khoản AWS | Áp dụng chính sách SCPs, Consolidated Billing |
| **AWS Billing Dashboard** | Quản lý chi phí | Bảng điều khiển theo dõi chi tiêu và thanh toán | Xem chi phí tháng trước, tháng này và dự báo |
| **AWS Cost Explorer** | Quản lý chi phí | Trực quan hóa và dự báo xu hướng chi phí | Phân tích biến động chi phí, nhận gợi ý mua RI |
| **AWS Budgets** | Quản lý chi phí | Đặt hạn mức ngân sách và tự động cảnh báo | Bắn cảnh báo khi chi phí chạm ngưỡng 80%, 100% |
| **AWS Cost and Usage Report (CUR)** | Quản lý chi phí | Báo cáo chi tiết nhất về mức sử dụng tài nguyên | Xuất file vào S3, tích hợp truy vấn phân tích Athena |
| **AWS Support Plans** | Hỗ trợ kỹ thuật | Dịch vụ giải đáp kỹ thuật và tư vấn kiến trúc | 4 gói hỗ trợ: Basic, Developer, Business, Enterprise |

---

### 4. Điểm cốt lõi cần ghi nhớ (Key Takeaways)
* **3 yếu tố chi phí:** Tính toán (giờ/giây), Lưu trữ (GB/tháng), Dữ liệu ra ngoài (Data Transfer Out). Dữ liệu vào (Inbound) miễn phí.
* **Reserved Instances (RI):** Giúp tiết kiệm tới 75% chi phí khi cam kết 1 hoặc 3 năm. AURI chiết khấu cao nhất.
* **AWS Organizations:** Quản lý cây tổ chức bằng SCP (giới hạn quyền tối đa), chia sẻ RI và gom nhóm chiết khấu qua Consolidated Billing.
* **Phân biệt công cụ chi phí:** AWS Budgets dùng để cảnh báo; Cost Explorer dùng để phân tích xu hướng và dự báo; CUR là báo cáo chi tiết nhất.
* **Hỗ trợ kỹ thuật:** Gói Business phản hồi sự cố production dưới 1 giờ; gói Enterprise có TAM riêng và phản hồi sự cố khẩn cấp dưới 15 phút.

---


## PHẦN 3: MÔ-ĐUN 3 - CƠ SỞ HẠ TẦNG TOÀN CẦU AWS
*(Module 3: AWS Global Infrastructure Overview)*

### 1. Mục tiêu học phần (Module Objectives)
* Phân biệt rõ các thành phần cấu thành cơ sở hạ tầng toàn cầu của AWS: **Khu vực (AWS Region)**, **Vùng sẵn sàng (Availability Zone - AZ)**, và **Điểm hiện diện (Points of Presence / Edge Locations)**.
* Hiểu rõ 4 tiêu chí cốt lõi khi lựa chọn AWS Region cho hệ thống.
* Nắm vững kiến trúc đa vùng sẵn sàng (*Multi-AZ*) để đạt độ sẵn sàng cao và khả năng chịu lỗi.
* Phân loại toàn diện các nhóm dịch vụ của AWS (Lưu trữ, Tính toán, Cơ sở dữ liệu, Mạng, Bảo mật, Quản lý chi phí, Quản trị).
* Thực hành điều hướng và nhận diện dịch vụ trên **AWS Management Console**.

---

### 2. Nội dung chi tiết trọng tâm (Detailed Breakdown)

#### A. Kiến trúc Cơ sở hạ tầng toàn cầu AWS (AWS Global Infrastructure)
Hạ tầng toàn cầu AWS được thiết kế để cung cấp môi trường đám mây linh hoạt, có khả năng mở rộng cao, an toàn và có độ tin cậy vượt trội. Gồm 3 thành phần phân cấp chính:

1. **Khu vực AWS (AWS Region):**
   * Là một vùng địa lý vật lý riêng biệt trên thế giới, nơi AWS đặt các cụm trung tâm dữ liệu. Ví dụ: `us-east-1` (Bắc Virginia), `ap-southeast-1` (Singapore), `ap-northeast-1` (Tokyo).
   * **Tính cô lập:** Mỗi Region hoàn toàn độc lập và tách biệt với các Region khác. Lỗi ở một Region không bao giờ gây ảnh hưởng trực tiếp tới Region khác.
   * Người dùng toàn quyền kiểm soát việc dữ liệu được lưu trữ ở Region nào và dữ liệu không bao giờ tự động sao chép sang Region khác nếu không được cấu hình rõ ràng.
   * **Bốn tiêu chuẩn khi lựa chọn AWS Region:**
     1. *Quản trị dữ liệu và tuân thủ pháp lý (Data Governance & Legal Compliance):* Nhiều quốc gia yêu cầu dữ liệu người dùng phải được lưu trữ trong phạm vi biên giới quốc gia đó.
     2. *Độ trễ đối với người dùng cuối (Proximity / Latency):* Chọn Region gần đa số người dùng cuối nhất để giảm độ trễ mạng và tăng tốc độ tải trang.
     3. *Tính sẵn có của dịch vụ (Service Availability):* Các dịch vụ mới nhất có thể xuất hiện tại một số Region lớn trước khi mở rộng sang các Region khác.
     4. *Chi phí dịch vụ (Cost & Pricing):* Giá của cùng một dịch vụ có thể khác nhau giữa các Region do chi phí điện năng, thuế và vận hành tại địa phương.

2. **Vùng sẵn sàng (Availability Zone - AZ):**
   * Mỗi AWS Region chứa **tối thiểu 2 hoặc nhiều hơn (thường từ 3 đến 6) Vùng sẵn sàng (AZ)**.
   * Một AZ bao gồm **một hoặc nhiều trung tâm dữ liệu vật lý riêng biệt**, được trang bị nguồn điện dự phòng, hệ thống mạng và hệ thống làm mát độc lập.
   * **Khoảng cách vật lý an toàn:** Các AZ trong cùng một Region cách nhau một khoảng cách địa lý an toàn (vài chục km) để tránh cùng gặp sự cố thiên tai (lũ lụt, động đất, mất điện diện rộng), nhưng đủ gần để kết nối với nhau qua mạng cáp quang riêng biệt có băng thông cực cao và độ trễ cực thấp (< 2 mili-giây).
   * **Quy ước đặt tên:** Mã Region kèm theo một chữ cái thường, ví dụ: Region `us-east-1` có các AZ là `us-east-1a`, `us-east-1b`, `us-east-1c`...
   * **Triển khai Multi-AZ:** Chạy ứng dụng hoặc nhân bản CSDL trên ít nhất 2 AZ giúp hệ thống tự động duy trì hoạt động khi một trung tâm dữ liệu gặp sự cố.

3. **Trung tâm dữ liệu AWS (AWS Data Centers):**
   * Nơi đặt hàng trăm ngàn máy chủ vật lý của AWS, được bảo vệ nghiêm ngặt bằng nhiều lớp an ninh vật lý (camera sinh trắc học, thẻ từ, bảo vệ 24/7).
   * Mọi trung tâm dữ liệu đều có máy phát điện dự phòng và nhiều nhà cung cấp đường truyền viễn thông độc lập.

4. **Điểm hiện diện (Points of Presence - PoP):**
   * Bao gồm hàng trăm **Địa điểm biên (Edge Locations)** và số lượng ít hơn các **Bộ nhớ đệm biên khu vực (Regional Edge Caches)** trên toàn cầu.
   * Nằm ở các thành phố lớn trên khắp thế giới để lưu đệm (*cache*) nội dung gần với người dùng nhất, phục vụ cho dịch vụ CDN **Amazon CloudFront** và dịch vụ DNS **Amazon Route 53**.

#### B. Đặc tính kiến trúc của hạ tầng AWS
* **Tính co giãn (Elasticity):** Khả năng tự động mở rộng tài nguyên khi nhu cầu tăng và tự động giải phóng tài nguyên khi nhu cầu giảm.
* **Khả năng mở rộng (Scalability):** Khả năng đáp ứng sự tăng trưởng khối lượng công việc trong tương lai mà không làm giảm hiệu năng hệ thống.
* **Độ tin cậy và khả năng chịu lỗi (Reliability & Fault Tolerance):** Khả năng duy trì hoạt động bình thường ngay cả khi một số thành phần phần cứng bị hỏng.

#### C. Phân loại các nhóm dịch vụ AWS cốt lõi (AWS Service Categories)
Mô-đun 3 phân loại toàn bộ hệ sinh thái dịch vụ AWS thành các nhóm chức năng chính:
1. **Lưu trữ (Storage):** Amazon S3, Amazon EBS, Amazon EFS, Amazon S3 Glacier.
2. **Tính toán (Compute):** Amazon EC2, Amazon EC2 Auto Scaling, Amazon ECS, Amazon ECR, AWS Elastic Beanstalk, AWS Lambda, Amazon EKS, AWS Fargate.
3. **Cơ sở dữ liệu (Database):** Amazon RDS, Amazon Aurora, Amazon Redshift, Amazon DynamoDB.
4. **Mạng và phân phối nội dung (Networking & Content Delivery):** Amazon VPC, Elastic Load Balancing, Amazon CloudFront, AWS Transit Gateway, Amazon Route 53, AWS Direct Connect, AWS VPN.
5. **Bảo mật, danh tính và tuân thủ (Security, Identity & Compliance):** AWS IAM, AWS Organizations, Amazon Cognito, AWS Artifact, AWS KMS, AWS Shield.
6. **Quản lý chi phí (Cost Management):** AWS Cost and Usage Report, AWS Budgets, AWS Cost Explorer.
7. **Quản lý và quản trị (Management & Governance):** AWS Management Console, AWS Config, Amazon CloudWatch, AWS Auto Scaling, AWS CLI, AWS Trusted Advisor, AWS Well-Architected Tool, AWS CloudTrail.

---

### 3. Danh mục các dịch vụ & công cụ AWS trong Mô-đun 3
| Tên Dịch vụ / Công cụ | Phân nhóm | Chức năng cốt lõi | Đặc điểm nổi bật & Trường hợp sử dụng |
| :--- | :--- | :--- | :--- |
| **AWS Global Infrastructure** | Cơ sở hạ tầng | Mạng lưới điện toán toàn cầu của AWS | Gồm Regions, Availability Zones, Data Centers, Edge Locations |
| **AWS Region** | Cơ sở hạ tầng | Khu vực địa lý độc lập chứa các AZ | Chọn Region dựa trên tuân thủ, độ trễ, dịch vụ, chi phí |
| **Availability Zone (AZ)** | Cơ sở hạ tầng | Cụm trung tâm dữ liệu độc lập trong Region | Thiết kế kiến trúc Multi-AZ để đảm bảo High Availability |
| **Edge Location** | Cơ sở hạ tầng | Điểm hiện diện lưu cache dữ liệu tại biên | Tăng tốc phân phối web và video cho Amazon CloudFront |
| **Regional Edge Cache** | Cơ sở hạ tầng | Tầng bộ nhớ đệm dung lượng lớn hơn Edge Location | Nằm giữa máy chủ gốc và Edge Location để tối ưu cache hit |

---

### 4. Điểm cốt lõi cần ghi nhớ (Key Takeaways)
* **Phân biệt Region và AZ:** Một Region là một khu vực địa lý; một Region có tối thiểu 2 AZ; mỗi AZ gồm 1 hoặc nhiều trung tâm dữ liệu vật lý riêng biệt.
* **Tiêu chuẩn chọn Region:** 1. Tuân thủ pháp lý; 2. Giảm độ trễ (gần người dùng); 3. Dịch vụ sẵn có; 4. Chi phí.
* **Edge Location:** Không dùng để chạy máy chủ EC2 hay cơ sở dữ liệu, mà dùng để lưu cache nội dung cho CloudFront và định tuyến Route 53.
* **Kiến trúc Multi-AZ:** Luôn là giải pháp chuẩn để đạt được tính sẵn sàng cao (High Availability) và khả năng chịu lỗi (Fault Tolerance) trên AWS.

---


## PHẦN 4: MÔ-ĐUN 4 - BẢO MẬT ĐÁM MÂY AWS
*(Module 4: AWS Cloud Security)*

### 1. Mục tiêu học phần (Module Objectives)
* Hiểu sâu sắc **Mô hình trách nhiệm chia sẻ (AWS Shared Responsibility Model)** giữa AWS và khách hàng.
* Nắm vững các thành phần của **AWS Identity and Access Management (IAM)**: User, Group, Role, Policy, MFA.
* Nắm rõ các thực hành tốt nhất (*Best Practices*) để bảo mật một tài khoản AWS mới.
* Sử dụng **AWS Organizations** và **Service Control Policies (SCPs)** để bảo vệ môi trường đa tài khoản.
* Hiểu cách thức mã hóa dữ liệu khi lưu trữ (*at rest*) và khi truyền tải (*in transit*) bằng **AWS KMS** và **TLS/SSL**.
* Nhận diện các dịch vụ bảo mật, phát hiện và tuân thủ: **AWS Shield**, **AWS Config**, **AWS Artifact**, **AWS CloudTrail**.

---

### 2. Nội dung chi tiết trọng tâm (Detailed Breakdown)

#### A. Mô hình trách nhiệm chia sẻ của AWS (AWS Shared Responsibility Model)
Bảo mật trên AWS là sự phối hợp trách nhiệm giữa AWS và khách hàng:
1. **Trách nhiệm CỦA AWS (Security OF the Cloud):**
   * AWS chịu trách nhiệm bảo vệ toàn bộ cơ sở hạ tầng vật lý và cơ sở hạ tầng ảo hóa vận hành các dịch vụ đám mây.
   * Bao gồm: Phần cứng máy chủ, hệ thống mạng vật lý, cơ sở vật chất trung tâm dữ liệu, phần mềm ảo hóa (*hypervisor*), an ninh vật lý và các tiện ích vận hành.
2. **Trách nhiệm của KHÁCH HÀNG (Security IN the Cloud):**
   * Khách hàng chịu trách nhiệm đối với bất kỳ thành phần nào mà họ lựa chọn triển khai và cấu hình trên AWS.
   * Bao gồm: Dữ liệu khách hàng, mã hóa dữ liệu, quản lý danh tính và quyền truy cập (IAM), hệ điều hành khách trên máy ảo EC2 (vá lỗi, cập nhật OS), cấu hình tường lửa mạng (Security Groups, Network ACLs), cấu hình mạng con và bảng định tuyến.
* **Phân định trách nhiệm theo mô hình dịch vụ:**
  * *IaaS (Amazon EC2):* Khách hàng chịu trách nhiệm nhiều nhất (cấu hình OS, cài đặt phần mềm, vá bảo mật, cấu hình mạng).
  * *PaaS (AWS Elastic Beanstalk, RDS):* AWS quản lý phần cứng, OS và cài đặt engine CSDL; khách hàng chỉ quản lý code ứng dụng, dữ liệu và phân quyền.
  * *SaaS:* AWS quản lý gần như toàn bộ hạ tầng và phần mềm; khách hàng chỉ quản lý dữ liệu và quyền truy cập người dùng.

| Thành phần bảo mật | Trách nhiệm của AWS | Trách nhiệm của Khách hàng |
| :--- | :---: | :---: |
| **Bảo vệ vật lý trung tâm dữ liệu** | **Có** | Không |
| **Cơ sở hạ tầng phần cứng & mạng vật lý** | **Có** | Không |
| **Phần mềm ảo hóa (Hypervisor)** | **Có** | Không |
| **Hệ điều hành khách trên EC2 (Vá lỗi OS)** | Không | **Có** |
| **Nhóm bảo mật (Security Groups) & Tường lửa** | Không | **Có** |
| **Quản lý tài khoản IAM & Mật khẩu** | Không | **Có** |
| **Mã hóa dữ liệu khách hàng (At-rest & In-transit)** | Không | **Có** |
| **Dữ liệu của khách hàng** | Không | **Có** |

#### B. Quản lý danh tính và quyền truy cập (AWS IAM)
Dịch vụ miễn phí cho phép kiểm soát an toàn quyền truy cập tài nguyên AWS.
1. **Các thành phần cốt lõi của IAM:**
   * **IAM User (Người dùng):** Đại diện cho một người hoặc một ứng dụng cần tương tác với tài nguyên AWS. Cung cấp thông tin xác thực (*credentials*).
   * **IAM Group (Nhóm người dùng):** Tập hợp các IAM User có chung nhiệm vụ. Gán chính sách quyền vào Group sẽ tự động áp dụng cho tất cả thành viên trong Group. Không thể lồng Group trong Group.
   * **IAM Policy (Chính sách):** Tài liệu định dạng **JSON** xác định rõ quyền hạn: ai được phép làm gì trên tài nguyên nào và dưới điều kiện gì.
   * **IAM Role (Vai trò):** Một danh tính IAM không gắn với mật khẩu hay khóa truy cập cố định. Được cấp quyền tạm thời cho một dịch vụ AWS (ví dụ cấp quyền cho EC2 instance đọc dữ liệu từ S3) hoặc người dùng từ hệ thống khác (*Federated Users*).
2. **Cấu trúc tài liệu IAM Policy (JSON):**
   * `Version`: Phiên bản ngôn ngữ chính sách (thường là `"2012-10-17"`).
   * `Statement`: Danh sách các câu lệnh gồm:
     * `Effect`: `"Allow"` (Cho phép) hoặc `"Deny"` (Từ chối).
     * `Action`: Danh sách các hành động API cụ thể (ví dụ: `["s3:GetObject", "ec2:Describe*"]`).
     * `Resource`: Danh sách các tài nguyên áp dụng chính sách, định danh bằng mã **ARN** (*Amazon Resource Name*).
     * `Condition` *(Tùy chọn)*: Điều kiện để chính sách có hiệu lực (ví dụ chỉ cho phép từ dải IP nhất định hoặc bắt buộc bật MFA).
3. **Cơ chế đánh giá quyền hạn của IAM:**
   * **Mặc định:** Mọi quyền đều bị từ chối ngầm định (*Implicit Deny*).
   * Phải có một câu lệnh cho phép tường minh (*Explicit Allow*) thì hành động mới được thực thi.
   * Một câu lệnh từ chối tường minh (*Explicit Deny*) **luôn luôn ghi đè và vô hiệu hóa** mọi câu lệnh Allow.
4. **Các loại thông tin xác thực bảo mật trong IAM:**
   * *Tên đăng nhập và Mật khẩu:* Dùng để truy cập AWS Management Console.
   * *Khóa truy cập (Access Key ID & Secret Access Key):* Dùng để xác thực khi gọi API từ AWS CLI hoặc AWS SDK.
   * *Cặp khóa SSH (Key Pairs):* Dùng để xác thực kết nối vào EC2 instance.
5. **Xác thực đa yếu tố (Multi-Factor Authentication - MFA):**
   * Yêu cầu người dùng cung cấp thêm một mã số xác thực động (từ thiết bị phần cứng hoặc ứng dụng di động như Google Authenticator) bên cạnh tên đăng nhập và mật khẩu.
6. **Nguyên tắc đặc quyền tối thiểu (Principle of Least Privilege):**
   * Chỉ cấp đúng các quyền tối thiểu cần thiết để người dùng hoặc dịch vụ hoàn thành công việc được giao, không cấp thừa quyền.

#### C. Thực hành tốt nhất để bảo mật tài khoản AWS mới (Best Practices)
1. **Khóa và ngừng sử dụng tài khoản Root của AWS:** Tài khoản Root có toàn quyền tuyệt đối với mọi tài nguyên và thanh toán. Chỉ dùng tài khoản Root để thiết lập tài khoản ban đầu và các tác vụ đặc biệt (thay đổi gói hỗ trợ, đóng tài khoản).
2. **Bật xác thực đa yếu tố (MFA):** Bật MFA bắt buộc cho tài khoản Root và tất cả người dùng IAM.
3. **Tạo người dùng IAM riêng biệt:** Không chia sẻ tài khoản dùng chung; mỗi cá nhân có một tài khoản IAM riêng.
4. **Sử dụng IAM Groups để gán quyền:** Gán chính sách quyền vào Group thay vì gán trực tiếp cho từng cá nhân.
5. **Cấu hình chính sách mật khẩu mạnh (Strong Password Policy):** Đặt quy định về độ dài, ký tự đặc biệt và thời hạn đổi mật khẩu định kỳ.
6. **Ủy quyền bằng IAM Roles:** Sử dụng Role cho ứng dụng chạy trên EC2 hoặc dịch vụ AWS thay vì lưu cứng thông tin Access Key trong code.
7. **Bật AWS CloudTrail:** Ghi lại toàn bộ lịch sử các lệnh gọi API trong tài khoản để phục vụ kiểm toán và điều tra bảo mật.

#### D. Các dịch vụ bảo mật dữ liệu & tài khoản nâng cao
* **AWS Organizations & Service Control Policies (SCPs):** Thiết lập ranh giới quyền hạn tối đa cho các tài khoản con, ngăn không cho tài khoản con tắt CloudTrail hay xóa các tài nguyên bảo mật quan trọng.
* **AWS Key Management Service (AWS KMS):**
  * Dịch vụ được quản lý giúp dễ dàng tạo và kiểm soát các khóa mã hóa dữ liệu (*Customer Master Keys - CMK*).
  * Tích hợp sẵn với hầu hết các dịch vụ lưu trữ AWS (EBS, S3, RDS, DynamoDB) để mã hóa dữ liệu tự động bằng thuật toán chuẩn AES-256.
* **Amazon Cognito:**
  * Dịch vụ quản lý xác thực và phân quyền cho ứng dụng di động và web.
  * Hỗ trợ tạo thư mục người dùng (*User Pools*) và đăng nhập qua mạng xã hội (Google, Facebook, Apple, Amazon) hoặc các nhà cung cấp danh tính doanh nghiệp SAML 2.0.
* **AWS Shield:**
  * Dịch vụ bảo vệ chống tấn công từ chối dịch vụ phân tán (DDoS) được quản lý.
  * *AWS Shield Standard:* Tự động kích hoạt miễn phí cho tất cả khách hàng AWS, bảo vệ chống lại các cuộc tấn công DDoS phổ biến ở tầng mạng và tầng giao vận (Tầng 3 và Tầng 4 OSI).
  * *AWS Shield Advanced:* Gói trả phí chuyên sâu, bảo vệ chống tấn công DDoS phức tạp ở tầng ứng dụng (Tầng 7), bảo vệ tài chính trước chi phí tăng đột biến do tấn công, và hỗ trợ 24/7 từ Đội ngũ ứng phó sự cố DDoS (*DDoS Response Team - DRT*).
* **Bảo mật dữ liệu khi lưu trữ (At-rest) và khi truyền tải (In-transit):**
  * *At-rest:* Dữ liệu lưu trên đĩa được mã hóa bằng AWS KMS.
  * *In-transit:* Dữ liệu truyền trên mạng được mã hóa bằng giao thức bảo mật TLS/SSL. Sử dụng **AWS Certificate Manager (ACM)** để cấp phát và quản lý chứng chỉ SSL/TLS miễn phí.

#### E. Bảo đảm tuân thủ pháp lý (Compliance)
* **AWS Config:**
  * Dịch vụ theo dõi, ghi nhật ký và đánh giá liên tục các thay đổi cấu hình của tài nguyên AWS theo thời gian thực.
  * Tự động kiểm tra cấu hình thực tế so với các quy tắc tuân thủ mong muốn (*Config Rules*) và cảnh báo tài nguyên không tuân thủ.
* **AWS Artifact:**
  * Cổng thông tin tự phục vụ trực tuyến của AWS, cung cấp quyền truy cập miễn phí vào các báo cáo kiểm toán bảo mật và tuân thủ quốc tế của AWS (ví dụ: SOC 1/2/3, ISO 27001, PCI DSS, HIPAA) cũng như các thỏa thuận pháp lý (như BAA).

---

### 3. Danh mục các dịch vụ & công cụ AWS trong Mô-đun 4
| Tên Dịch vụ / Công cụ | Phân nhóm | Chức năng cốt lõi | Đặc điểm nổi bật & Trường hợp sử dụng |
| :--- | :--- | :--- | :--- |
| **AWS Identity and Access Management (IAM)** | Bảo mật & Danh tính | Quản lý xác thực và phân quyền tài nguyên AWS | Miễn phí, quản lý User, Group, Role, Policy JSON |
| **AWS Key Management Service (KMS)** | Bảo mật & Mã hóa | Tạo và quản lý các khóa mã hóa dữ liệu | Tích hợp mã hóa phong bì AES-256 cho S3, EBS, RDS |
| **Amazon Cognito** | Bảo mật & Danh tính | Quản lý danh tính người dùng cho web & mobile app | Hỗ trợ User Pools, Identity Pools, đăng nhập mạng xã hội |
| **AWS Shield** | Bảo mật & Bảo vệ mạng | Chống tấn công từ chối dịch vụ phân tán (DDoS) | Standard bảo vệ L3/L4 miễn phí; Advanced bảo vệ L7 có SLA |
| **AWS CloudTrail** | Quản lý & Quản trị | Ghi nhật ký mọi hoạt động và lệnh gọi API trên AWS | Phục vụ kiểm toán, truy vết ai đã làm gì, khi nào, từ đâu |
| **AWS Config** | Quản lý & Quản trị | Theo dõi lịch sử cấu hình và đánh giá tuân thủ | Cảnh báo khi cấu hình tài nguyên sai lệch với tiêu chuẩn |
| **AWS Artifact** | Bảo mật & Tuân thủ | Cổng tải báo cáo tuân thủ và thỏa thuận pháp lý | Tải chứng chỉ ISO, SOC, PCI DSS để nộp cho kiểm toán |
| **AWS Certificate Manager (ACM)** | Bảo mật & Mã hóa | Cung cấp và gia hạn tự động chứng chỉ SSL/TLS | Tích hợp chứng chỉ miễn phí cho ELB và CloudFront |

---

### 4. Điểm cốt lõi cần ghi nhớ (Key Takeaways)
* **Mô hình trách nhiệm chia sẻ:** AWS chịu trách nhiệm bảo mật **CỦA** đám mây (hạ tầng, phần cứng, data center); Khách hàng chịu trách nhiệm bảo mật **TRONG** đám mây (dữ liệu, IAM, OS máy ảo, security groups).
* **IAM Policy:** Được viết bằng JSON. Explicit Deny luôn luôn có quyền lực cao nhất, đè bẹp mọi Explicit Allow.
* **IAM Role:** Dùng để cấp quyền tạm thời cho dịch vụ AWS hoặc người dùng, không bao giờ nhúng cứng access key vào mã nguồn.
* **Bảo mật tài khoản Root:** Khóa access key, bật MFA bắt buộc, chỉ dùng cho các thao tác thiết lập đặc thù.
* **AWS Shield:** Standard miễn phí chống DDoS L3/L4; Advanced trả phí chống L7; AWS WAF bảo vệ tầng ứng dụng chống SQL Injection / XSS.
* **AWS Config vs CloudTrail:** CloudTrail ghi nhật ký "ai đã thực hiện hành động gì vào lúc nào"; AWS Config ghi nhận "tài nguyên đã thay đổi cấu hình như thế nào theo thời gian".

---


## PHẦN 5: MÔ-ĐUN 5 - MẠNG VÀ PHÂN PHỐI NỘI DUNG
*(Module 5: Networking and Content Delivery)*

### 1. Mục tiêu học phần (Module Objectives)
* Nắm vững các khái niệm cơ bản về mạng máy tính: IP, IPv4, IPv6, CIDR, mô hình OSI.
* Hiểu sâu về dịch vụ đám mây riêng ảo **Amazon VPC (Virtual Private Cloud)** và các thành phần: Subnet, Route Table, ENI.
* Phân biệt và ứng dụng các cơ chế kết nối mạng: **Internet Gateway (IGW)**, **NAT Gateway**, **VPC Peering**, **AWS Site-to-Site VPN**, **AWS Direct Connect**, **VPC Endpoints**, **AWS Transit Gateway**.
* Thiết lập an ninh mạng hai lớp vững chắc: **Security Groups (Nhóm bảo mật)** và **Network ACLs (Danh sách kiểm soát truy cập mạng)**.
* Sử dụng dịch vụ DNS đám mây **Amazon Route 53** và các chính sách định tuyến lưu lượng.
* Tối ưu hóa phân phối nội dung toàn cầu với mạng CDN **Amazon CloudFront**.

---

### 2. Nội dung chi tiết trọng tâm (Detailed Breakdown)

#### A. Kiến thức nền tảng về mạng máy tính (Networking Basics)
* **Địa chỉ IP:** Địa chỉ số duy nhất gán cho mỗi thiết bị tham gia vào mạng máy tính.
  * *IPv4 (32-bit):* Gồm 4 octet biểu diễn dưới dạng số thập phân cách nhau bởi dấu chấm (ví dụ: `192.0.2.0`), cung cấp khoảng 4,3 tỷ địa chỉ.
  * *IPv6 (128-bit):* Biểu diễn dưới dạng các nhóm số hexa cách nhau bởi dấu hai chấm (ví dụ: `2600:1f18:22ba:8c00:ba86:a05e:a5ba:00FF`), giải quyết triệt để vấn đề cạn kiệt địa chỉ IPv4.
* **Định tuyến liên miền không phân lớp (Classless Inter-Domain Routing - CIDR):**
  * Ký hiệu dạng `Địa chỉ IP / Tiền tố mạng` (ví dụ: `10.0.0.0/16` hoặc `192.168.1.0/24`).
  * Số sau dấu gạch chéo thể hiện số bit cố định của phần mạng (*Network Prefix*), các bit còn lại dành cho phần định danh thiết bị (*Host Identifier*).
  * Ví dụ: `/16` có $2^{32-16} = 2^{16} = 65,536$ địa chỉ IP; `/24` có $2^{32-24} = 2^8 = 256$ địa chỉ IP. Tiền tố càng lớn thì số lượng IP trong dải mạng càng nhỏ.
* **Mô hình kết nối các hệ thống mở (OSI 7 Layers):**
  * Tầng 7 (Application): HTTP, HTTPS, DNS, FTP.
  * Tầng 4 (Transport): TCP, UDP (kiểm soát luồng và cổng kết nối).
  * Tầng 3 (Network): IP, ICMP (định tuyến gói tin).

#### B. Đám mây riêng ảo Amazon VPC (Virtual Private Cloud)
* **Amazon VPC là gì?** Là một mạng ảo cô lập về mặt logic dành riêng cho tài khoản AWS của bạn trong một AWS Region cụ thể. Bạn có toàn quyền kiểm soát dải địa chỉ IP, cấu hình bảng định tuyến, mạng con và các cổng kết nối mạng.
* **Mạng con (Subnets):**
  * Là một phân đoạn dải IP bên trong VPC. Mỗi Subnet **bắt buộc phải nằm trọn vẹn trong một Vùng sẵn sàng (AZ)** duy nhất, không thể trải rộng qua nhiều AZ.
  * **5 địa chỉ IP dành riêng của AWS:** Trong bất kỳ Subnet nào, AWS luôn giữ lại 5 địa chỉ IP đầu và cuối cho mục đích quản trị mạng (ví dụ với subnet `10.0.0.0/24` gồm 256 IP, khách hàng chỉ có thể sử dụng $256 - 5 = 251$ IP):
    * `.0`: Địa chỉ mạng (*Network Address*).
    * `.1`: Địa chỉ bộ định tuyến VPC (*VPC Router*).
    * `.2`: Địa chỉ máy chủ phân giải DNS của AWS.
    * `.3`: Địa chỉ dành riêng cho việc mở rộng trong tương lai.
    * `.255`: Địa chỉ quảng bá mạng (*Network Broadcast* - VPC không hỗ trợ broadcast nhưng vẫn giữ lại IP này).
  * **Phân loại Subnet:**
    * *Public Subnet (Mạng con công khai):* Có bảng định tuyến dẫn trực tiếp ra Internet Gateway (IGW). Dùng để đặt các máy chủ công khai (Web Server, Load Balancer).
    * *Private Subnet (Mạng con riêng tư):* Không có tuyến đường trực tiếp ra Internet. Dùng để đặt các dịch vụ nội bộ cần bảo mật cao (Backend API, Cơ sở dữ liệu).
* **Các loại địa chỉ IP trong VPC:**
  * *Private IPv4:* Địa chỉ nội bộ không định tuyến được trên Internet công cộng, giữ nguyên suốt vòng đời của instance.
  * *Public IPv4:* Địa chỉ công khai do AWS cấp phát động, tự động giải phóng và thay đổi khi instance bị dừng (*Stop*) và bật lại (*Start*).
  * *Elastic IP Address:* Địa chỉ IPv4 công khai tĩnh thuộc quyền sở hữu của tài khoản, có thể gán cố định cho instance hoặc ENI và giữ nguyên khi instance khởi động lại.
* **Giao diện mạng linh hoạt (Elastic Network Interface - ENI):** Card mạng ảo có thể gắn hoặc tháo rời linh hoạt giữa các EC2 instance trong cùng Subnet.
* **Bảng định tuyến (Route Table):** Tập hợp các quy tắc định hướng gói tin (*Routes*). Mỗi Subnet phải liên kết với một Route Table (nếu không gán thì mặc định dùng Main Route Table của VPC). Mọi Route Table đều có quy tắc nội bộ `local` để các Subnet trong cùng VPC giao tiếp với nhau.

#### C. Các tùy chọn kết nối mạng trong VPC (VPC Connectivity)
1. **Cổng Internet (Internet Gateway - IGW):**
   * Thành phần VPC có tính sẵn sàng cao, co giãn tự động, cho phép giao tiếp hai chiều giữa tài nguyên trong Public Subnet và Internet công cộng.
   * Cần có tuyến đường `0.0.0.0/0 -> igw-xxxx` trong Route Table của Public Subnet.
2. **Cổng chuyển đổi địa chỉ mạng (NAT Gateway):**
   * Dịch vụ được AWS quản lý hoàn toàn, **được đặt trong Public Subnet** và gắn một Elastic IP.
   * Cho phép các instance trong Private Subnet gửi gói tin ra ngoài Internet (để tải bản vá bảo mật, cập nhật phần mềm) nhưng **ngăn chặn hoàn toàn** các kết nối không mong muốn từ ngoài Internet chủ động khởi tạo vào Private Subnet.
3. **VPC Peering (Kết nối ngang hàng VPC):**
   * Kết nối mạng trực tiếp giữa 2 VPC với nhau bằng địa chỉ IP riêng của AWS, không đi qua Internet công cộng.
   * Hỗ trợ kết nối giữa các VPC trong cùng một tài khoản hoặc khác tài khoản, cùng Region hoặc khác Region (*Inter-Region Peering*).
   * **Không hỗ trợ định tuyến bắc cầu (Non-transitive routing):** Nếu VPC A kết nối với VPC B, và VPC B kết nối với VPC C, thì VPC A **không thể** tự động nói chuyện với VPC C qua B (phải tạo thêm kết nối Peering trực tiếp giữa A và C).
4. **AWS Site-to-Site VPN:**
   * Kết nối mạng trung tâm dữ liệu tại chỗ (*On-premises*) tới AWS VPC thông qua đường hầm mã hóa bảo mật IPsec trên môi trường Internet công cộng.
   * Yêu cầu cấu hình **Virtual Private Gateway (VGW)** ở phía AWS và **Customer Gateway (CGW)** ở phía trung tâm dữ liệu khách hàng.
5. **AWS Direct Connect (DX):**
   * Thiết lập một đường truyền mạng cáp quang vật lý chuyên dụng riêng biệt từ trung tâm dữ liệu khách hàng tới AWS thông qua đối tác viễn thông.
   * Hoàn toàn không đi qua mạng Internet công cộng, cung cấp băng thông cực lớn (1 Gbps đến 100 Gbps), độ trễ thấp nhất và ổn định tuyệt đối, tối ưu chi phí truyền dữ liệu lớn.
6. **Điểm cuối VPC (VPC Endpoints):**
   * Cho phép kết nối an toàn và riêng tư giữa VPC với các dịch vụ AWS mà không cần thông qua Internet Gateway, NAT Gateway hay kết nối VPN.
   * *Gateway Endpoints:* Hoàn toàn miễn phí, cấu hình qua Route Table, hỗ trợ 2 dịch vụ: **Amazon S3** và **Amazon DynamoDB**.
   * *Interface Endpoints (AWS PrivateLink):* Cấp phát một card mạng ENI gắn IP riêng trong Subnet của bạn, hỗ trợ hầu hết các dịch vụ AWS khác.
7. **AWS Transit Gateway:**
   * Hoạt động như một bộ định tuyến trung tâm (*Cloud Router*) theo mô hình hình sao (*Hub-and-Spoke*).
   * Đơn giản hóa việc kết nối hàng trăm, hàng nghìn VPC với nhau và với mạng On-premises, hỗ trợ định tuyến bắc cầu (*Transitive routing*), thay thế mô hình mạng lưới Peering phức tạp.
8. **Chia sẻ VPC (VPC Sharing):** Cho phép các tài khoản trong cùng AWS Organization chia sẻ các Subnet trong cùng một VPC do tài khoản quản lý sở hữu.

#### D. Bảo mật VPC: Security Groups và Network ACLs
AWS áp dụng mô hình phòng thủ theo chiều sâu (*Defense in Depth*) với 2 tầng tường lửa mạng:

| Đặc tính / Tiêu chí | Nhóm bảo mật (Security Group) | Danh sách kiểm soát truy cập mạng (Network ACL) |
| :--- | :--- | :--- |
| **Cấp độ bảo vệ** | Cấp độ **Phiên bản máy ảo (Instance / ENI)** | Cấp độ **Mạng con (Subnet)** |
| **Loại quy tắc hỗ trợ** | **Chỉ hỗ trợ quy tắc Cho phép (ALLOW)** | Hỗ trợ cả quy tắc **Cho phép (ALLOW)** và **Từ chối (DENY)** |
| **Trạng thái kết nối (State)** | **Có lưu trạng thái (Stateful):** Nếu lưu lượng vào được cho phép, lưu lượng phản hồi tự động được đi ra ngoài và ngược lại | **Không lưu trạng thái (Stateless):** Phải mở cả quy tắc chiều vào (Inbound) và chiều ra (Outbound) riêng biệt cho gói tin phản hồi |
| **Thứ tự xử lý quy tắc** | Đánh giá **đồng thời tất cả các quy tắc** trước khi quyết định cho phép | Đánh giá **tuần tự theo số thứ tự quy tắc** từ thấp đến cao; khớp quy tắc nào là áp dụng ngay |
| **Quy tắc mặc định** | Mặc định chặn toàn bộ Inbound; cho phép toàn bộ Outbound | Mặc định của VPC cho phép toàn bộ Inbound và Outbound |

#### E. Dịch vụ DNS đám mây Amazon Route 53
* Là dịch vụ web Hệ thống phân giải tên miền (DNS) có tính sẵn sàng cao và khả năng mở rộng cực lớn (cổng 53 chuẩn DNS).
* **Các chức năng chính:** Đăng ký tên miền (*Domain Registration*), Phân giải tên miền thành địa chỉ IP (*DNS Routing*), Kiểm tra sức khỏe máy chủ (*Health Checks*).
* **Các chính sách định tuyến (Routing Policies):**
  * *Simple Routing (Định tuyến đơn giản):* Ánh xạ một tên miền tới một địa chỉ IP duy nhất.
  * *Weighted Routing (Định tuyến theo trọng số):* Phân bổ tỷ lệ phần trăm lưu lượng truy cập tới nhiều máy chủ (ví dụ 80% tới hệ thống cũ, 20% tới hệ thống thử nghiệm mới).
  * *Latency-based Routing (Định tuyến theo độ trễ):* Tự động điều hướng người dùng tới AWS Region có độ trễ mạng thấp nhất.
  * *Failover Routing (Định tuyến chuyển đổi dự phòng):* Hỗ trợ cấu hình Active-Passive. Khi máy chủ chính gặp sự cố (Health check thất bại), Route 53 tự động chuyển hướng người dùng sang hệ thống dự phòng.
  * *Geolocation Routing (Định tuyến theo vị trí địa lý):* Định hướng dựa trên vị trí địa lý của người dùng (quốc gia, châu lục).
  * *Multi-value Answer Routing:* Trả về tối đa 8 bản ghi IP khỏe mạnh ngẫu nhiên để tăng tính sẵn sàng.

#### F. Mạng phân phối nội dung toàn cầu Amazon CloudFront
* Dịch vụ mạng phân phối nội dung (CDN) an toàn và tốc độ cao.
* Tích hợp với mạng lưới các **Edge Locations** và **Regional Edge Caches** trên khắp thế giới để lưu đệm (*cache*) các nội dung web tĩnh (hình ảnh, video, stylesheet) và nội dung động gần nhất với người dùng.
* **Lợi ích:**
  * Giảm tải cho máy chủ gốc (*Origin Server* như S3 Bucket hoặc EC2/ALB).
  * Giảm đáng kể độ trễ truyền tải nội dung (*Latency*), tăng tốc độ tải trang.
  * Tích hợp bảo mật mạnh mẽ ở tầng biên: Tự động chống DDoS với **AWS Shield Standard**, hỗ trợ tường lửa ứng dụng **AWS WAF** và chứng chỉ SSL/TLS miễn phí qua ACM.

---

### 3. Danh mục các dịch vụ & công cụ AWS trong Mô-đun 5
| Tên Dịch vụ / Công cụ | Phân nhóm | Chức năng cốt lõi | Đặc điểm nổi bật & Trường hợp sử dụng |
| :--- | :--- | :--- | :--- |
| **Amazon Virtual Private Cloud (VPC)** | Mạng & Phân phối | Mạng riêng ảo biệt lập trên đám mây AWS | Cấu hình dải IP CIDR, chia Subnet, Route Table |
| **Internet Gateway (IGW)** | Mạng & Phân phối | Cổng kết nối VPC với mạng Internet công cộng | Gắn vào VPC để Public Subnet có kết nối 2 chiều ra Internet |
| **NAT Gateway** | Mạng & Phân phối | Cho phép Private Subnet kết nối ra Internet an toàn | Đặt ở Public Subnet, ngăn kết nối chiều vào từ bên ngoài |
| **AWS Site-to-Site VPN** | Mạng & Phân phối | Kết nối mạng On-premises với VPC qua IPsec VPN | Đi qua Internet công cộng, mã hóa dữ liệu đường truyền |
| **AWS Direct Connect** | Mạng & Phân phối | Tuyến kết nối cáp quang vật lý riêng biệt tới AWS | Không qua Internet, băng thông cao 1-100 Gbps, độ trễ cực thấp |
| **VPC Endpoints / PrivateLink** | Mạng & Phân phối | Kết nối riêng tư tới dịch vụ AWS từ trong VPC | Gateway Endpoint miễn phí cho S3 & DynamoDB |
| **AWS Transit Gateway** | Mạng & Phân phối | Bộ điều phối mạng trung tâm mô hình Hub-and-Spoke | Kết nối hàng ngàn VPC và mạng nội bộ, hỗ trợ định tuyến bắc cầu |
| **Amazon Route 53** | Mạng & Phân phối | Dịch vụ DNS đám mây và kiểm tra sức khỏe | Đăng ký tên miền, hỗ trợ 7 chính sách định tuyến linh hoạt |
| **Amazon CloudFront** | Mạng & Phân phối | Mạng phân phối nội dung (CDN) toàn cầu | Lưu cache nội dung tĩnh/động tại Edge Locations, giảm độ trễ |

---

### 4. Điểm cốt lõi cần ghi nhớ (Key Takeaways)
* **Subnet:** Luôn nằm trọn vẹn trong 1 Vùng sẵn sàng (AZ). Mỗi Subnet bị giữ lại 5 địa chỉ IP dự phòng.
* **Public Subnet vs Private Subnet:** Public Subnet có Route Table trỏ ra Internet Gateway; Private Subnet trỏ ra NAT Gateway (hoặc không ra Internet).
* **Security Group vs NACL:** Security Group là Stateful (cấp instance, chỉ có Allow); Network ACL là Stateless (cấp subnet, có cả Allow và Deny theo số thứ tự quy tắc).
* **VPC Peering:** Không có tính bắc cầu (Non-transitive). Nếu muốn kết nối mạng quy mô lớn nhiều VPC, hãy dùng AWS Transit Gateway.
* **AWS Direct Connect:** Đường truyền mạng vật lý riêng, không đi qua Internet, bảo mật và độ trễ ổn định nhất.
* **Route 53:** Cổng 53, dịch vụ DNS đám mây hỗ trợ kiểm tra sức khỏe và định tuyến chuyển đổi dự phòng Failover.

---


## PHẦN 6: MÔ-ĐUN 6 - DỊCH VỤ TÍNH TOÁN
*(Module 6: Compute Services)*

### 1. Mục tiêu học phần (Module Objectives)
* Nắm vững bức tranh tổng thể các dịch vụ tính toán của AWS từ IaaS đến Serverless.
* Hiểu sâu sắc dịch vụ máy ảo **Amazon Elastic Compute Cloud (Amazon EC2)** và 9 quyết định trong trình khởi chạy phiên bản (*Launch Instance Wizard*).
* Nắm vững vòng đời của EC2 instance và cách quản lý địa chỉ IP, cặp khóa SSH, siêu dữ liệu (*Instance Metadata*).
* Phân tích và lựa chọn tối ưu giữa **5 mô hình tính phí của Amazon EC2** cùng 4 trụ cột tối ưu chi phí.
* Hiểu rõ công nghệ Container trên AWS: phân biệt **Docker**, **Amazon ECS**, **Amazon EKS**, và cơ chế Serverless **AWS Fargate**.
* Nắm vững mô hình điện toán không máy chủ **AWS Lambda** (Event-driven computing).
* Sử dụng dịch vụ PaaS **AWS Elastic Beanstalk** để triển khai ứng dụng web nhanh chóng.

---

### 2. Nội dung chi tiết trọng tâm (Detailed Breakdown)

#### A. Tổng quan các dịch vụ tính toán của AWS (Compute Services Overview)
AWS cung cấp giải pháp tính toán đa dạng phù hợp cho từng khối lượng công việc:
* **Hạ tầng dưới dạng dịch vụ (IaaS):** *Amazon EC2* - Toàn quyền kiểm soát hệ điều hành và cấu hình phần cứng ảo.
* **Dịch vụ Container:** *Amazon ECS*, *Amazon EKS* - Đóng gói ứng dụng chạy nhất quán, quản lý cụm máy chủ container.
* **Serverless Container:** *AWS Fargate* - Chạy container mà không cần quản lý máy chủ bên dưới.
* **Điện toán Serverless (FaaS):** *AWS Lambda* - Chạy mã nguồn phản hồi theo sự kiện, không cần bận tâm đến máy chủ.
* **Nền tảng dưới dạng dịch vụ (PaaS):** *AWS Elastic Beanstalk* - Tải mã nguồn lên, AWS tự động cấp phát và điều phối toàn bộ hạ tầng.

#### B. Amazon Elastic Compute Cloud (Amazon EC2)
Amazon EC2 cung cấp năng lực tính toán có thể thay đổi quy mô linh hoạt trên đám mây thông qua các máy ảo gọi là **EC2 Instances**.

* **Chín quyết định chính khi khởi chạy EC2 Instance (Launch Instance Wizard):**
  1. **Chọn hình ảnh máy ảo (Amazon Machine Image - AMI):** Mẫu phần mềm đóng gói sẵn hệ điều hành (Linux/Windows), máy chủ ứng dụng và cấu hình. Các nguồn AMI:
     * *Quick Start:* Các AMI tiêu chuẩn do AWS cung cấp sẵn.
     * *AWS Marketplace:* Các AMI tích hợp sẵn phần mềm thương mại từ các hãng thứ ba.
     * *Community AMIs:* Các AMI do cộng đồng chia sẻ.
     * *My AMIs:* Các AMI tùy chỉnh do người dùng tự sao lưu từ instance của mình.
  2. **Chọn loại phiên bản (Instance Type):** Quyết định tỷ lệ phần cứng ảo gồm vCPU, RAM, bộ lưu trữ và băng thông mạng.
     * *Quy ước đặt tên (ví dụ: `t3.large`):* `t` là họ phiên bản (*Family*), `3` là thế hệ (*Generation*), `large` là kích cỡ (*Size*).
     * *5 họ phiên bản EC2 chính:*
       * *Đa dụng (General Purpose - t3, m5, m6g):* Cân bằng giữa CPU, RAM và mạng, thích hợp cho máy chủ web, môi trường dev.
       * *Tối ưu tính toán (Compute Optimized - c5, c6g):* Tỷ lệ CPU cao, dùng cho xử lý dữ liệu theo lô, mã hóa video, máy chủ game.
       * *Tối ưu bộ nhớ (Memory Optimized - r5, x1, z1d):* Dung lượng RAM cực lớn, dùng cho CSDL in-memory (Redis), xử lý dữ liệu lớn.
       * *Tính toán tăng tốc (Accelerated Computing - p3, g4):* Trang bị phần cứng GPU chuyên dụng, dùng cho Machine Learning, đồ họa 3D.
       * *Tối ưu lưu trữ (Storage Optimized - i3, d2):* Tốc độ đọc/ghi I/O trên ổ đĩa cực nhanh, dùng cho kho dữ liệu, hệ thống tệp phân tán.
  3. **Cấu hình mạng (Network Configuration):** Chọn VPC, Subnet cần triển khai và quyết định có tự động cấp Public IP hay không.
  4. **Gán vai trò IAM (IAM Role):** Gán IAM Role an toàn cho instance để ứng dụng chạy trên đó có thể truy cập dịch vụ AWS khác (như S3, DynamoDB) mà không cần lưu khóa truy cập bí mật (*Access Keys*) trong mã nguồn.
  5. **Tập lệnh dữ liệu người dùng (User Data Script):** Tập lệnh (Bash/PowerShell) tự động thực thi với quyền quản trị cao nhất (*root/administrator*) **chỉ trong lần khởi động đầu tiên** của instance. Dùng để cài đặt phần mềm, cập nhật hệ thống và kéo code về máy chủ.
  6. **Cấu hình lưu trữ (Storage Configuration):** Chọn volume gốc (*Root Volume*) chứa hệ điều hành và gắn thêm các ổ đĩa dữ liệu bổ sung (*Amazon EBS Volumes* hoặc *Instance Store*).
  7. **Thêm thẻ gắn nhãn (Tags):** Các cặp khóa - giá trị (*Key - Value*) để quản lý tài nguyên, kiểm soát phân quyền và phân bổ chi phí.
  8. **Thiết lập nhóm bảo mật (Security Group):** Tường lửa ảo kiểm soát cổng kết nối mạng và dải IP được phép truy cập vào/ra instance.
  9. **Chọn hoặc tạo cặp khóa (Key Pair):** Gồm một khóa công khai (*Public Key*) do AWS lưu trên máy chủ và một khóa riêng tư (*Private Key* định dạng `.pem` hoặc `.ppk`) do người dùng giữ. Dùng để xác thực kết nối an toàn SSH (với Linux) hoặc giải mã mật khẩu Administrator qua RDP (với Windows).

* **Vòng đời của EC2 Instance:**
  * *Launch -> Pending -> Running:* Instance đang hoạt động bình thường.
  * *Stopping -> Stopped:* Chỉ áp dụng cho instance dùng ổ đĩa Amazon EBS. Không tính phí CPU khi đã dừng, chỉ tính phí lưu trữ ổ đĩa EBS. Địa chỉ Public IPv4 động sẽ bị thu hồi.
  * *Shutting-down -> Terminated:* Instance bị xóa vĩnh viễn, tài nguyên tính toán bị giải phóng hoàn toàn.
  * *Reboot:* Khởi động lại hệ điều hành, instance giữ nguyên địa chỉ Private IP và Public IP.

* **Siêu dữ liệu phiên bản (Instance Metadata & User Data):**
  * Truy cập từ bên trong instance qua địa chỉ IP liên kết cục bộ đặc biệt: `http://169.254.169.254/latest/meta-data/` để lấy thông tin về instance (IP, tên AMI, instance type, security group).
  * Truy cập `http://169.254.169.254/latest/user-data/` để xem lại tập lệnh khởi tạo ban đầu.

#### C. Tối ưu chi phí Amazon EC2 (EC2 Cost Optimization)
* **Năm mô hình tính phí của Amazon EC2:**
  1. **Phiên bản theo nhu cầu (On-Demand Instances):**
     * Trả phí theo giây hoặc theo giờ cho dung lượng tính toán thực tế sử dụng.
     * Không cam kết dài hạn, không cần trả trước.
     * *Phù hợp:* Khối lượng công việc ngắn hạn, không thể dự đoán trước, hoặc ứng dụng đang trong giai đoạn phát triển/thử nghiệm.
  2. **Phiên bản đặt trước (Reserved Instances - RI):**
     * Cam kết sử dụng ổn định trong thời hạn 1 năm hoặc 3 năm.
     * Tiết kiệm tới **72% - 75%** so với On-Demand.
     * *Phù hợp:* Ứng dụng có trạng thái ổn định, khối lượng công việc chạy liên tục quanh năm.
  3. **Phiên bản giao ngay (Spot Instances):**
     * Tận dụng năng lực tính toán còn dư thừa trong trung tâm dữ liệu của AWS với mức giá giảm tới **90%** so với On-Demand.
     * AWS có thể thu hồi instance bất kỳ lúc nào với cảnh báo trước **2 phút** khi AWS cần lại tài nguyên.
     * *Phù hợp:* Các tác vụ xử lý hàng loạt (*batch processing*), render đồ họa, phân tích dữ liệu lớn, tính toán khoa học có khả năng chịu lỗi và gián đoạn.
  4. **Phiên bản chuyên dụng (Dedicated Instances):** Máy ảo chạy trên phần cứng vật lý chuyên dụng cho riêng một khách hàng (cách ly phần cứng với các khách hàng khác của AWS).
  5. **Máy chủ chuyên dụng (Dedicated Hosts):** Máy chủ vật lý thực tế được gán riêng hoàn toàn cho khách hàng, cho phép kiểm soát sâu cấu hình socket, core và tận dụng các giấy phép phần mềm sẵn có của doanh nghiệp (*Bring Your Own License - BYOL*).

* **Bốn trụ cột tối ưu hóa chi phí EC2:**
  1. *Chọn đúng kích cỡ (Right-sizing):* Chọn loại và kích thước instance phù hợp nhất với yêu cầu hiệu năng thực tế, tránh cấp phát dư thừa.
  2. *Tăng tính co giãn (Increase elasticity):* Tự động tắt máy ngoài giờ làm việc hoặc sử dụng Auto Scaling để giảm bớt instance khi nhu cầu thấp.
  3. *Mô hình tính phí tối ưu (Optimal pricing model):* Kết hợp linh hoạt giữa On-Demand (xử lý đỉnh tải), Reserved Instances (xử lý tải nền ổn định) và Spot Instances (xử lý tác vụ tính toán phụ).
  4. *Tối ưu hóa lựa chọn lưu trữ (Optimize storage):* Giảm kích thước hoặc chọn loại ổ đĩa EBS có chi phí phù hợp với yêu cầu I/O.

#### D. Dịch vụ Container trên AWS
* **Khái niệm Container:** Là giải pháp ảo hóa ở cấp độ hệ điều hành. Đóng gói mã nguồn cùng toàn bộ thư viện, file cấu hình và thành phần phụ thuộc vào một gói duy nhất, đảm bảo ứng dụng chạy đồng nhất trên mọi môi trường. So với máy ảo (VM), Container khởi động nhanh tính bằng giây và tiêu thụ ít tài nguyên hơn do dùng chung kernel của hệ điều hành máy chủ.
* **Docker:** Nền tảng phần mềm mã nguồn mở phổ biến nhất để đóng gói và vận hành container.
* **Amazon Elastic Container Service (Amazon ECS):** Dịch vụ điều phối container độc quyền của AWS, có độ mở rộng cao, tích hợp sâu với IAM, VPC và ELB.
* **Amazon Elastic Kubernetes Service (Amazon EKS):** Dịch vụ chạy Kubernetes được quản lý hoàn toàn trên AWS, đảm bảo tương thích 100% với các công cụ mã nguồn mở của hệ sinh thái Kubernetes.
* **Hai mô hình khởi chạy Container (Launch Types):**
  * *EC2 Launch Type:* Người dùng tự quản lý và bảo trì các máy chủ EC2 cấu thành cụm (*cluster*).
  * *AWS Fargate Launch Type:* Cơ chế tính toán **Serverless cho container**. Người dùng chỉ định lượng CPU và RAM cho container, AWS tự động cấp phát và quản lý hạ tầng bên dưới. Khách hàng không cần quản lý bất kỳ máy chủ EC2 nào.
* **Amazon Elastic Container Registry (Amazon ECR):** Kho lưu trữ (*registry*) container image riêng tư, bảo mật, được AWS quản lý toàn phần.

#### E. Điện toán không máy chủ AWS Lambda (Serverless Computing)
* **AWS Lambda là gì?** Là dịch vụ tính toán Serverless chạy mã nguồn để phản hồi các sự kiện (*Event-driven*) và tự động quản lý toàn bộ tài nguyên tính toán bên dưới.
* **Nguyên lý hoạt động:** Mã nguồn (*Lambda Function*) chỉ chạy khi có sự kiện kích hoạt (*Event Trigger*), tự động co giãn theo số lượng yêu cầu đồng thời và tắt đi ngay khi thực thi xong.
* **Chính sách tính phí:** Chỉ tính phí theo số lượng yêu cầu gọi hàm và thời gian chạy thực tế tính bằng mili-giây (*pay-per-use*). Khi không có sự kiện kích hoạt, chi phí hoàn toàn bằng **0**.
* **Nguồn kích hoạt sự kiện (Event Sources):** Tải file lên Amazon S3, thêm bản ghi vào Amazon DynamoDB, gọi HTTP qua Amazon API Gateway, sự kiện theo lịch trình từ Amazon EventBridge/CloudWatch Events, thông báo từ SNS/SQS.
* **Thông số kỹ thuật của AWS Lambda:**
  * Thời gian thực thi tối đa cho một lượt gọi hàm (*Timeout*): **15 phút** (900 giây).
  * Bộ nhớ RAM phân bổ: Từ **128 MB** đến **10,240 MB (10 GB)**. CPU được cấp phát tỷ lệ thuận theo dung lượng RAM.
  * Hỗ trợ nhiều ngôn ngữ: Python, Node.js, Java, C#, Go, Ruby, hoặc Custom Runtime.

#### F. Nền tảng dưới dạng dịch vụ AWS Elastic Beanstalk (PaaS)
* Dịch vụ giúp lập trình viên nhanh chóng triển khai và mở rộng ứng dụng web mà không cần bận tâm về việc cấu hình máy chủ, mạng hay hệ điều hành.
* **Quy trình sử dụng:** Lập trình viên chỉ cần tải mã nguồn ứng dụng (viết bằng Java, .NET, PHP, Node.js, Python, Ruby, Go hoặc Docker) lên Elastic Beanstalk.
* Dịch vụ tự động xử lý toàn bộ việc cấp phát máy chủ EC2, cấu hình mạng VPC, thiết lập cân bằng tải (ELB), cấu hình nhóm tự động mở rộng (Auto Scaling) và giám sát sức khỏe ứng dụng.
* **Chi phí:** Bản thân Elastic Beanstalk **hoàn toàn miễn phí**; người dùng chỉ trả tiền cho các tài nguyên AWS bên dưới do nó tạo ra. Người dùng vẫn giữ toàn quyền kiểm soát và can thiệp cấu hình hạ tầng bên dưới bất kỳ lúc nào.

---

### 3. Danh mục các dịch vụ & công cụ AWS trong Mô-đun 6
| Tên Dịch vụ / Công cụ | Phân nhóm | Chức năng cốt lõi | Đặc điểm nổi bật & Trường hợp sử dụng |
| :--- | :--- | :--- | :--- |
| **Amazon Elastic Compute Cloud (EC2)** | Tính toán | Máy ảo linh hoạt trên nền tảng đám mây | Kiểm soát toàn quyền OS, nhiều họ instance phù hợp mọi tải |
| **Amazon Machine Image (AMI)** | Tính toán | Bản đóng gói hệ điều hành và phần mềm mẫu | Dùng làm khuôn mẫu để khởi chạy hàng loạt instance EC2 |
| **Amazon Elastic Container Service (ECS)** | Tính toán / Container | Dịch vụ điều phối container độc quyền của AWS | Đơn giản, tích hợp sâu với hạ tầng mạng và bảo mật AWS |
| **Amazon Elastic Kubernetes Service (EKS)** | Tính toán / Container | Dịch vụ quản lý cụm Kubernetes chuẩn mã nguồn mở | Phù hợp cho doanh nghiệp chuẩn hóa trên nền tảng Kubernetes |
| **AWS Fargate** | Tính toán / Serverless | Cơ chế chạy container không cần quản lý máy chủ | Hoạt động cùng ECS và EKS, trả tiền theo tài nguyên container |
| **Amazon Elastic Container Registry (ECR)** | Tính toán / Container | Kho lưu trữ và quản lý Docker container images | Bảo mật cao, tích hợp quét lỗ hổng bảo mật của image |
| **AWS Lambda** | Tính toán / Serverless | Chạy code phản hồi theo sự kiện không cần máy chủ | Tối đa 15 phút/lần chạy, tự co giãn, tính phí theo mili-giây |
| **AWS Elastic Beanstalk** | Tính toán / PaaS | Triển khai và quản trị ứng dụng web tự động | Tải code lên là chạy, AWS tự lo ELB, Auto Scaling, EC2 |

---

### 4. Điểm cốt lõi cần ghi nhớ (Key Takeaways)
* **EC2 Instance Type:** Nhớ các họ: General Purpose (m/t), Compute (c), Memory (r), Storage (i), Accelerated (p/g).
* **Mô hình mua EC2:** On-Demand (linh hoạt, ngắn hạn); Reserved Instances (cam kết 1-3 năm, tiết kiệm tới 75%); Spot Instances (rẻ tới 90%, có thể bị gián đoạn sau 2 phút báo trước).
* **EC2 User Data vs Metadata:** User Data là script chạy 1 lần khi tạo máy; Metadata lấy thông tin nội tại của máy qua IP `169.254.169.254`.
* **Container vs VM:** Container ảo hóa ở tầng OS, khởi động nhanh, chiếm ít tài nguyên; AWS Fargate là serverless container engine.
* **AWS Lambda:** Timeout tối đa 15 phút, tính phí theo mili-giây, lý tưởng cho kiến trúc Event-driven và Microservices.
* **Elastic Beanstalk:** Dịch vụ PaaS nhanh nhất để đưa ứng dụng web lên mây, không tính phí dịch vụ.

---


## PHẦN 7: MÔ-ĐUN 7 - DỊCH VỤ LƯU TRỮ
*(Module 7: Storage Services)*

### 1. Mục tiêu học phần (Module Objectives)
* Phân biệt rõ ràng 3 hình thức lưu trữ dữ liệu cơ bản: **Lưu trữ khối (Block Storage)**, **Lưu trữ đối tượng (Object Storage)**, và **Lưu trữ tệp (File Storage)**.
* Nắm vững kiến trúc và tính năng của ổ cứng ảo **Amazon Elastic Block Store (Amazon EBS)**: các loại volume SSD/HDD, Snapshot, mã hóa.
* Làm chủ dịch vụ lưu trữ đối tượng **Amazon Simple Storage Service (Amazon S3)**: cấu trúc Bucket/Object, tính năng mở rộng, độ bền 11 số 9.
* Phân biệt chi tiết **các lớp lưu trữ của Amazon S3 (Storage Classes)** và chính sách vòng đời (*Lifecycle Policies*).
* Hiểu sâu về hệ thống tệp chia sẻ đám mây **Amazon Elastic File System (Amazon EFS)** và kiến trúc Mount Target.
* Nắm vững giải pháp lưu trữ kho lạnh dài hạn **Amazon S3 Glacier** và **S3 Glacier Deep Archive**.

---

### 2. Nội dung chi tiết trọng tâm (Detailed Breakdown)

#### A. So sánh ba hình thức lưu trữ dữ liệu (Block vs Object vs File Storage)
* **Lưu trữ khối (Block Storage):**
  * Dữ liệu được chia nhỏ thành các khối (*blocks*) có kích thước cố định, mỗi khối có một địa chỉ định danh riêng biệt nhưng không chứa metadata.
  * Khi muốn thay đổi một ký tự trong một tệp 1 GB, hệ thống chỉ cần ghi đè đúng khối chứa ký tự đó.
  * Tốc độ truy xuất và độ trễ cực thấp (tính bằng mili-giây).
  * Thích hợp cho: Hệ điều hành (Boot volume), Cơ sở dữ liệu quan hệ (chạy trên EC2).
  * *Đại diện AWS:* **Amazon EBS**, **EC2 Instance Store**.
* **Lưu trữ đối tượng (Object Storage):**
  * Dữ liệu được lưu trữ nguyên vẹn dưới dạng các đối tượng (*Objects*) độc lập, mỗi đối tượng bao gồm: Dữ liệu thực tế (*Payload*), Siêu dữ liệu (*Metadata*) mô tả chi tiết, và Khóa định danh duy nhất toàn cầu (*Key*).
  * Không thể sửa đổi một phần đối tượng: Muốn thay đổi 1 byte thì phải tải lên lại toàn bộ đối tượng mới để ghi đè.
  * Khả năng mở rộng dung lượng gần như vô hạn, truy cập trực tiếp qua giao thức web HTTP/HTTPS và API RESTful.
  * Thích hợp cho: Ảnh, video, file cài đặt phần mềm, dữ liệu sao lưu, Data Lake cho phân tích dữ liệu lớn, hosting website tĩnh.
  * *Đại diện AWS:* **Amazon S3**.
* **Lưu trữ tệp (File Storage):**
  * Dữ liệu được tổ chức dưới dạng cấu trúc cây thư mục phân cấp (*hierarchical directory tree*), truy cập thông qua các giao thức chia sẻ tệp mạng tiêu chuẩn như NFS (cho Linux) hoặc SMB (cho Windows).
  * Cho phép **hàng ngàn máy khách truy cập và cùng đọc/ghi đồng thời** vào một hệ thống tệp dùng chung.
  * Thích hợp cho: Hệ thống quản trị nội dung (CMS như WordPress), thư mục home của người dùng, phân tích dữ liệu lớn.
  * *Đại diện AWS:* **Amazon EFS** (cho Linux), **Amazon FSx** (cho Windows/Lustre).

| Tiêu chí | Lưu trữ Khối (Amazon EBS) | Lưu trữ Đối tượng (Amazon S3) | Lưu trữ Tệp (Amazon EFS) |
| :--- | :--- | :--- | :--- |
| **Đơn vị lưu trữ** | Khối (Block) | Đối tượng (Object) | Tệp tin (File) |
| **Giao thức truy cập** | Gắn trực tiếp qua bus phần cứng ảo | HTTP / HTTPS (API REST) | NFSv4 (Giao thức mạng) |
| **Khả năng chia sẻ** | Thường gắn vào 1 EC2 duy nhất | Toàn cầu qua Internet / API | Hàng ngàn EC2 cùng gắn đồng thời |
| **Phạm vi triển khai** | Nằm trong một **Availability Zone** | Nằm trong một **Region** (đa AZ) | Toàn bộ **Region** (đa AZ) |
| **Kích thước tối đa** | 16 TiB / volume | 5 TB / đối tượng (Tổng bucket vô hạn) | Tự động mở rộng đến cấp độ Petabyte |

#### B. Amazon Elastic Block Store (Amazon EBS)
* **Khái niệm:** Dịch vụ cung cấp các ổ cứng ảo cấp khối (*Block-level storage volumes*) để gắn vào một phiên bản Amazon EC2.
* **Tính độc lập & Độ bền:**
  * EBS Volume tồn tại độc lập với vòng đời của EC2 instance. Khi dừng (*Stop*) instance, dữ liệu trên EBS vẫn còn nguyên vẹn.
  * Mọi EBS Volume được tự động sao chép dự phòng bên trong một Vùng sẵn sàng (AZ) để chống lại sự cố hỏng hóc phần cứng, đạt độ tin cậy 99.8% - 99.9%.
  * **Ràng buộc:** Một EBS volume chỉ có thể gắn vào một EC2 instance nằm trong **cùng một Availability Zone (AZ)** với nó.
* **Bốn loại volume Amazon EBS chính:**
  1. **Nhóm ổ đĩa thể rắn (SSD-backed):**
     * *General Purpose SSD (gp2 / gp3):* Cân bằng tối ưu giữa chi phí và hiệu năng. Băng thông cơ sở và IOPS cao, khuyến nghị cho đa số các khối lượng công việc (boot volume hệ điều hành, môi trường phát triển, ứng dụng web).
     * *Provisioned IOPS SSD (io1 / io2 / io2 Block Express):* Cung cấp hiệu năng I/O cực cao và ổn định với độ trễ dưới 1 mili-giây. Dùng cho các cơ sở dữ liệu quan hệ quy mô lớn (Oracle, SQL Server, SAP HANA) đòi hỏi hàng chục ngàn IOPS.
  2. **Nhóm ổ đĩa cứng (HDD-backed):**
     * *Throughput Optimized HDD (st1):* Tối ưu thông lượng đọc/ghi tuần tự lớn với chi phí thấp. Dùng cho xử lý dữ liệu lớn (Big Data), Data Warehouse, xử lý tệp nhật ký (Log processing). Không thể dùng làm boot volume.
     * *Cold HDD (sc1):* Ổ đĩa có chi phí thấp nhất của EBS, dùng cho dữ liệu ít truy cập thường xuyên (Cold data), dữ liệu lưu trữ dự phòng. Không thể dùng làm boot volume.
* **EBS Snapshots (Bản chụp nhanh):**
  * Là bản sao lưu tại một thời điểm (*Point-in-time backup*) của EBS volume, được lưu trữ an toàn trên **Amazon S3**.
  * **Cơ chế sao chép gia tăng (Incremental):** Lần chụp đầu tiên sao chép toàn bộ dữ liệu; các lần chụp sau chỉ lưu lại các khối dữ liệu có sự thay đổi, giúp tiết kiệm tối đa dung lượng lưu trữ và chi phí.
  * Dùng để phục hồi dữ liệu, tạo volume mới hoặc di chuyển volume sang một AZ khác hoặc một Region khác.
* **Mã hóa Amazon EBS:** Hỗ trợ mã hóa dữ liệu trên volume và các snapshot phát sinh trong suốt bằng **AWS KMS** (chuẩn AES-256) mà không ảnh hưởng tới hiệu năng I/O của máy chủ.

#### C. Amazon Simple Storage Service (Amazon S3)
* **Khái niệm:** Dịch vụ lưu trữ đối tượng hàng đầu của AWS, được quản lý hoàn toàn, cung cấp khả năng mở rộng dung lượng gần như vô hạn.
* **Cấu trúc lưu trữ:**
  * *Bucket (Thùng chứa):* Là thư mục gốc cấp cao nhất để chứa các đối tượng. Tên Bucket phải là **duy nhất trên toàn cầu** (*Globally Unique*) trong toàn bộ hệ thống AWS. Mỗi Bucket được tạo trong một Region cụ thể.
  * *Object (Đối tượng):* Là các tệp tin lưu trong Bucket. Kích thước một đối tượng từ **0 byte đến 5 TB**. Tải lên một lần tối đa 5 GB (nếu tệp lớn hơn 5 GB, bắt buộc sử dụng cơ chế *Multipart Upload*).
* **Độ bền và Tính sẵn sàng:**
  * Được thiết kế với độ bền dữ liệu (*Durability*) lên tới **99.999999999% (11 số 9)** trong một năm bằng cách tự động sao chép dự phòng dữ liệu trên tối thiểu **3 Vùng sẵn sàng (AZ)** trong một Region.
  * Độ sẵn sàng (*Availability*) từ 99.5% đến 99.99% tùy thuộc vào lớp lưu trữ.
* **Các lớp lưu trữ của Amazon S3 (S3 Storage Classes):**
  1. *S3 Standard:* Dành cho dữ liệu thường xuyên truy cập, độ trễ mili-giây, độ sẵn sàng 99.99%.
  2. *S3 Intelligent-Tiering:* Tự động tối ưu chi phí bằng cách di chuyển đối tượng giữa các tầng truy cập (Frequent, Infrequent, Archive Instant) dựa trên tần suất sử dụng thực tế mà không cần cấu hình phức tạp.
  3. *S3 Standard-Infrequent Access (S3 Standard-IA):* Dành cho dữ liệu ít truy cập nhưng cần truy xuất ngay lập tức khi có yêu cầu. Chi phí lưu trữ/GB rẻ hơn S3 Standard nhưng phát sinh thêm phí truy xuất dữ liệu (*Retrieval fee*).
  4. *S3 One Zone-Infrequent Access (S3 One Zone-IA):* Chỉ lưu dữ liệu trong **duy nhất 1 Vùng sẵn sàng (AZ)**. Tiết kiệm 20% chi phí so với Standard-IA, phù hợp cho dữ liệu sao lưu có thể tái tạo lại được nếu AZ bị hỏng.
  5. *S3 Glacier Instant Retrieval:* Lưu trữ tài liệu lưu trữ dài hạn ít khi dùng, nhưng khi cần có thể truy xuất tức thì trong vài mili-giây.
  6. *S3 Glacier Flexible Retrieval:* Lưu trữ dữ liệu kho lạnh với chi phí rất rẻ, thời gian truy xuất từ vài phút đến vài giờ.
  7. *S3 Glacier Deep Archive:* Lớp lưu trữ **có chi phí thấp nhất trên toàn bộ AWS**, dành cho dữ liệu lưu trữ 7 đến 10 năm phục vụ tuân thủ pháp lý, thời gian truy xuất từ 12 đến 48 giờ.
* **Các tính năng nổi bật của Amazon S3:**
  * *Chính sách vòng đời (S3 Lifecycle Policies):* Tự động chuyển đổi lớp lưu trữ của đối tượng (ví dụ từ S3 Standard sang S3 Standard-IA sau 30 ngày, sang Glacier sau 90 ngày) hoặc tự động xóa vĩnh viễn sau một khoảng thời gian.
  * *Quản lý phiên bản (S3 Versioning):* Lưu giữ nhiều phiên bản của cùng một đối tượng trong bucket, bảo vệ dữ liệu chống lại việc bị vô tình ghi đè hoặc xóa nhầm.
  * *Lưu trữ website tĩnh (Static Website Hosting):* Cho phép cấu hình bucket S3 làm máy chủ phục vụ website tĩnh (HTML, CSS, JS) với chi phí cực thấp và khả năng chịu tải hàng triệu người dùng.
  * *Sao chép dữ liệu (S3 Replication):* Tự động sao chép đối tượng sang bucket khác cùng Region (*SRR - Same-Region Replication*) hoặc sang Region khác (*CRR - Cross-Region Replication*).
  * *Bảo mật:* Mặc định mọi bucket mới tạo đều ở chế độ riêng tư (*Private*). Sử dụng *S3 Bucket Policy*, *Access Control Lists (ACLs)* hoặc tính năng *S3 Block Public Access* để kiểm soát an toàn.

#### D. Amazon Elastic File System (Amazon EFS)
* Là hệ thống tệp lưu trữ chia sẻ (*Shared File Storage*) dạng đàn hồi trên nền tảng đám mây AWS, hỗ trợ giao thức mạng tiêu chuẩn **NFSv4** dành cho các hệ điều hành Linux.
* **Khả năng co giãn tự động:** Tự động tăng dung lượng khi bạn thêm tệp và tự động giảm dung lượng khi bạn xóa tệp. Người dùng không cần cấp phát trước dung lượng ổ đĩa.
* **Đặc tính Multi-AZ & Multi-Attach:** Dữ liệu trong EFS được tự động lưu trữ trên nhiều Vùng sẵn sàng (AZ). Thông qua các **Mount Targets** được tạo trong từng Subnet, hàng ngàn máy chủ Amazon EC2 có thể kết nối đồng thời và cùng đọc/ghi vào một hệ thống tệp EFS chung.

#### E. Dịch vụ lưu trữ kho lạnh Amazon S3 Glacier
* Dịch vụ lưu trữ dữ liệu dài hạn chuyên dụng, chú trọng bảo mật tối đa, độ bền 11 số 9 và chi phí cực thấp.
* **Các khái niệm cốt lõi:**
  * *Archive (Tệp lưu trữ):* Mỗi file lưu trong Glacier là một archive, kích thước tối đa lên tới 40 TB.
  * *Vault (Kho lưu trữ):* Vùng chứa các archive.
  * *Vault Lock:* Tính năng khóa chính sách kho lưu trữ, thực thi cơ chế **WORM (Write Once, Read Many)** để tuân thủ các quy định tài chính và pháp lý nghiêm ngặt (ngăn chặn việc sửa đổi hoặc xóa dữ liệu trong thời gian lưu trữ).
* **Ba chế độ truy xuất dữ liệu từ S3 Glacier Flexible Retrieval:**
  1. *Expedited (Khẩn cấp):* Truy xuất dữ liệu trong vòng **1 đến 5 phút** (chi phí cao nhất).
  2. *Standard (Tiêu chuẩn):* Truy xuất dữ liệu trong vòng **3 đến 5 giờ**.
  3. *Bulk (Số lượng lớn):* Truy xuất khối lượng dữ liệu khổng lồ với chi phí thấp nhất trong vòng **5 đến 12 giờ**.

---

### 3. Danh mục các dịch vụ & công cụ AWS trong Mô-đun 7
| Tên Dịch vụ / Công cụ | Phân nhóm | Chức năng cốt lõi | Đặc điểm nổi bật & Trường hợp sử dụng |
| :--- | :--- | :--- | :--- |
| **Amazon Elastic Block Store (EBS)** | Lưu trữ | Ổ đĩa ảo cấp khối gắn vào máy ảo EC2 | Nằm trong 1 AZ, hỗ trợ SSD/HDD, Snapshot lưu trên S3 |
| **Amazon Simple Storage Service (S3)** | Lưu trữ | Lưu trữ đối tượng dung lượng không giới hạn | Độ bền 11 số 9, lưu trên đa AZ, đa dạng lớp lưu trữ |
| **Amazon Elastic File System (EFS)** | Lưu trữ | Hệ thống tệp chia sẻ mạng cho Linux (NFSv4) | Tự co giãn dung lượng, nhiều EC2 cùng đọc/ghi đồng thời |
| **Amazon S3 Glacier** | Lưu trữ | Lưu trữ dữ liệu kho lạnh dài hạn chi phí thấp | Hỗ trợ Vault Lock WORM, 3 chế độ lấy dữ liệu (Expedited, Standard, Bulk) |
| **AWS Snow Family** | Di chuyển dữ liệu | Thiết bị phần cứng vật lý vận chuyển dữ liệu lớn | Snowcone (8 TB), Snowball Edge (80 TB), Snowmobile (100 PB) |

---

### 4. Điểm cốt lõi cần ghi nhớ (Key Takeaways)
* **Phân biệt phạm vi:** EBS nằm trong **1 AZ**; S3 và EFS nằm trên **toàn bộ Region (đa AZ)**.
* **EBS vs EFS:** EBS chỉ gắn vào 1 EC2 (trong cùng AZ); EFS cho phép hàng ngàn EC2 từ nhiều AZ cùng gắn và chia sẻ file đồng thời.
* **EBS Snapshot:** Là bản chụp gia tăng (Incremental) và được lưu an toàn trên Amazon S3.
* **Amazon S3:** Tên Bucket là duy nhất trên toàn cầu; độ bền dữ liệu thiết kế là 11 số 9; kích thước file tối đa 5 TB (trên 5 GB dùng Multipart Upload).
* **S3 Lifecycle:** Dùng để tự động tối ưu chi phí bằng cách đẩy file cũ sang Glacier hoặc xóa tự động.
* **S3 Glacier Deep Archive:** Là lớp lưu trữ có chi phí rẻ nhất trên toàn bộ hệ thống AWS.

---


## PHẦN 8: MÔ-ĐUN 8 - DỊCH VỤ CƠ SỞ DỮ LIỆU
*(Module 8: Database Services)*

### 1. Mục tiêu học phần (Module Objectives)
* Phân biệt rõ sự khác nhau giữa **Cơ sở dữ liệu tự quản lý (Unmanaged)** trên EC2 và **Cơ sở dữ liệu được quản lý (Managed Database)** bởi AWS.
* So sánh bản chất và ứng dụng của CSDL quan hệ (**Relational / SQL**) và CSDL phi quan hệ (**Non-relational / NoSQL**).
* Làm chủ dịch vụ cơ sở dữ liệu quan hệ **Amazon Relational Database Service (Amazon RDS)**: 6 công cụ CSDL, cấu hình Multi-AZ và Read Replicas.
* Hiểu sâu về dịch vụ NoSQL Serverless **Amazon DynamoDB**: Bảng, Mục dữ liệu, Thuộc tính, Khóa chính, Query vs Scan.
* Nắm vững kiến trúc kho dữ liệu đám mây **Amazon Redshift** (Columnar storage, MPP).
* Phân tích sức mạnh vượt trội của CSDL quan hệ cấp doanh nghiệp **Amazon Aurora**.

---

### 2. Nội dung chi tiết trọng tâm (Detailed Breakdown)

#### A. Dịch vụ Cơ sở dữ liệu Tự quản lý và Dịch vụ được Quản lý
* **Tự quản lý CSDL (Chạy trên máy ảo Amazon EC2 hoặc On-premises):**
  * Người dùng phải tự thực hiện toàn bộ: mua sắm phần cứng, cài đặt hệ điều hành, cài đặt phần mềm CSDL, cấu hình mạng, vá lỗi bảo mật OS và DB engine, tự thiết lập kịch bản sao lưu dự phòng, tự cấu hình cụm máy chủ dự phòng tính sẵn sàng cao (*High Availability*) và tự xử lý mở rộng phần cứng khi quá tải.
  * *Ưu điểm:* Toàn quyền can thiệp vào nhân hệ điều hành và file cấu hình sâu của CSDL.
* **Dịch vụ được quản lý (AWS Managed Database Services như Amazon RDS, Aurora, DynamoDB):**
  * AWS tự động hóa và chịu trách nhiệm xử lý toàn bộ các công việc nặng nhọc mang tính lặp lại: cấp phát máy chủ, bảo trì phần cứng, cài đặt và cập nhật bản vá OS/DB engine tự động, sao lưu dữ liệu tự động hàng ngày, giám sát và tự động chuyển đổi dự phòng (*failover*) khi gặp sự cố phần cứng.
  * *Trách nhiệm của khách hàng:* Chỉ tập trung vào tối ưu hóa ứng dụng, thiết kế cấu trúc bảng (*schema design*), tối ưu chỉ mục (*indexes*) và viết các câu truy vấn hiệu quả.

| Tác vụ quản trị | Tự quản lý trên EC2 | Dịch vụ được quản lý (Amazon RDS) |
| :--- | :---: | :---: |
| **Tối ưu hóa ứng dụng và câu truy vấn** | Khách hàng | Khách hàng |
| **Thiết kế lược đồ (Schema) và chỉ mục** | Khách hàng | Khách hàng |
| **Cài đặt và cập nhật bản vá phần mềm CSDL** | Khách hàng | **AWS tự động thực hiện** |
| **Cài đặt và cập nhật bản vá Hệ điều hành** | Khách hàng | **AWS tự động thực hiện** |
| **Tự động sao lưu và khôi phục dữ liệu** | Khách hàng | **AWS tự động thực hiện** |
| **Tính sẵn sàng cao và tự động Failover** | Khách hàng | **AWS tự động thực hiện** |
| **Bảo trì và thay thế phần cứng hỏng** | Khách hàng | **AWS tự động thực hiện** |

#### B. Phân loại Cơ sở dữ liệu: Quan hệ (SQL) vs Phi quan hệ (NoSQL)
* **Cơ sở dữ liệu quan hệ (Relational / SQL Databases):**
  * Dữ liệu được tổ chức dưới dạng các bảng nghiêm ngặt gồm các hàng (*Rows*) và cột (*Columns*).
  * Lược đồ cố định (*Fixed Schema*), dữ liệu có quan hệ chặt chẽ thông qua các khóa ngoại (*Foreign Keys*).
  * Hỗ trợ giao dịch đảm bảo tính toàn vẹn **ACID** (Atomicity, Consistency, Isolation, Durability), truy vấn dữ liệu phức tạp bằng ngôn ngữ SQL (phép JOIN nhiều bảng).
  * Mở rộng quy mô chủ yếu theo chiều dọc (*Scale-up* - tăng CPU/RAM máy chủ).
  * *Đại diện AWS:* **Amazon RDS**, **Amazon Aurora**.
* **Cơ sở dữ liệu phi quan hệ (Non-relational / NoSQL Databases):**
  * Lưu trữ dữ liệu linh hoạt dưới các mô hình: Khóa - Giá trị (*Key-Value*), Tài liệu (*Document / JSON*), Cột rộng (*Wide-column*), hoặc Đồ thị (*Graph*).
  * Lược đồ linh hoạt (*Flexible Schema* - mỗi bản ghi có thể có các trường thuộc tính khác nhau mà không cần định nghĩa trước).
  * Tối ưu hóa cho tốc độ đọc/ghi siêu nhanh với độ trễ thấp ở quy mô khổng lồ.
  * Mở rộng quy mô theo chiều ngang (*Scale-out* - tự động phân vùng và chia nhỏ dữ liệu trên hàng trăm máy chủ).
  * *Đại diện AWS:* **Amazon DynamoDB**, **Amazon DocumentDB**, **Amazon Neptune**.

#### C. Dịch vụ Cơ sở dữ liệu quan hệ Amazon RDS
Dịch vụ CSDL quan hệ được quản lý hoàn toàn trên nền tảng AWS.
* **Hỗ trợ sáu công cụ cơ sở dữ liệu hàng đầu (6 Database Engines):**
  1. **Amazon Aurora** (Độc quyền của AWS, tối ưu hóa đám mây).
  2. **PostgreSQL**.
  3. **MySQL**.
  4. **MariaDB**.
  5. **Oracle**.
  6. **Microsoft SQL Server**.
* **Hai kiến trúc mở rộng và sẵn sàng cao của Amazon RDS:**
  1. **Triển khai Multi-AZ (Đảm bảo High Availability & Fault Tolerance):**
     * AWS tự động tạo một phiên bản máy chủ chính (*Primary DB Instance*) ở một AZ và một phiên bản máy chủ dự phòng (*Standby DB Instance*) ở một AZ khác trong cùng Region.
     * **Cơ chế đồng bộ (Synchronous Replication):** Mọi thao tác ghi dữ liệu vào máy chủ chính đều được đồng bộ hóa tức thì sang máy chủ dự phòng.
     * **Tự động chuyển đổi dự phòng (Automatic Failover):** Khi máy chủ chính gặp sự cố (mất điện, hỏng phần cứng, bảo trì), RDS tự động chuyển đổi sang máy chủ dự phòng trong vòng 60 đến 120 giây mà không cần thay đổi chuỗi kết nối của ứng dụng (DNS endpoint giữ nguyên).
     * *Lưu ý:* Máy chủ Standby **không phục vụ lưu lượng đọc/ghi** của người dùng trong điều kiện bình thường, chỉ làm nhiệm vụ dự phòng.
  2. **Bản sao chỉ đọc (Read Replicas - Đảm bảo Read Scalability):**
     * Dành cho các ứng dụng có khối lượng truy vấn đọc dữ liệu rất lớn (*Read-heavy workloads* như trang tin tức, báo cáo phân tích).
     * **Cơ chế bất đồng bộ (Asynchronous Replication):** Dữ liệu từ Primary DB được sao chép bất đồng bộ sang tối đa **5 Read Replicas**.
     * Giúp giảm tải đọc cho máy chủ CSDL chính.
     * Read Replicas có thể được đặt trong cùng AZ, khác AZ, hoặc thậm chí ở khác Region (*Cross-Region Read Replica*).
     * Khi cần thiết, Read Replica có thể được thăng cấp (*Promote*) thành một Primary DB độc lập.
* **Chính sách tính phí của Amazon RDS:**
  * Tính phí theo giờ chạy của DB instance (loại máy chủ CPU/RAM) và hình thức mua (On-Demand hoặc Reserved DB Instances).
  * Dung lượng lưu trữ cấp phát (GB/tháng) và số lượng yêu cầu I/O phát sinh.
  * Dung lượng lưu trữ sao lưu vượt quá 100% dung lượng CSDL đang hoạt động.
  * Chi phí truyền dữ liệu ra ngoài Internet.

#### D. Dịch vụ NoSQL Serverless Amazon DynamoDB
* **Amazon DynamoDB là gì?** Là dịch vụ CSDL NoSQL khóa-giá trị (*Key-Value*) và tài liệu (*Document*) được quản lý hoàn toàn, Serverless, cung cấp hiệu năng ổn định với độ trễ dưới 10 mili-giây (*single-digit millisecond latency*) ở bất kỳ quy mô dữ liệu nào.
* **Đặc tính kỹ thuật cốt lõi:**
  * Dữ liệu được lưu trữ 100% trên ổ đĩa thể rắn (SSD).
  * Tự động sao chép dự phòng dữ liệu trên **3 Vùng sẵn sàng (AZ)** trong cùng một Region.
  * Tự động phân vùng (*Partitioning*) và mở rộng dung lượng cũng như năng lực xử lý mà không làm gián đoạn dịch vụ.
* **Cấu trúc dữ liệu trong DynamoDB:**
  * *Bảng (Table):* Tập hợp các mục dữ liệu.
  * *Mục dữ liệu (Item):* Tương đương một hàng trong CSDL quan hệ. Kích thước tối đa của một item là **400 KB**.
  * *Thuộc tính (Attribute):* Tương đương một cột trong CSDL quan hệ. Không yêu cầu schema cố định (mỗi item có thể có số lượng và loại thuộc tính hoàn toàn khác nhau).
* **Khóa chính trong DynamoDB (Primary Key):**
  * *Khóa phân vùng đơn (Simple Partition Key):* Một thuộc tính duy nhất dùng để băm (*hash*) và xác định phân vùng vật lý lưu trữ dữ liệu.
  * *Khóa kết hợp (Composite Primary Key):* Gồm **Khóa phân vùng (Partition Key)** kết hợp với **Khóa sắp xếp (Sort Key)**. Cho phép lưu nhiều item có cùng Partition Key nhưng khác nhau về Sort Key.
* **Hai phương thức truy xuất dữ liệu:**
  * **Query (Truy vấn):** Tìm kiếm item dựa trên Partition Key (và tùy chọn điều kiện lọc trên Sort Key). Rất nhanh, hiệu quả cao và tiết kiệm năng lực đọc (*Read Capacity*).
  * **Scan (Quét):** Quét toàn bộ tất cả các item trong bảng rồi mới áp dụng bộ lọc. Rất tốn kém tài nguyên, thời gian xử lý chậm khi dữ liệu lớn (nên tránh dùng thường xuyên trên production).
* **DynamoDB Accelerator (DAX):** Bộ nhớ đệm *in-memory* được quản lý toàn phần dành riêng cho DynamoDB, giúp tăng tốc độ đọc dữ liệu từ mili-giây xuống **micro-giây** (*microsecond latency*).

#### E. Kho dữ liệu đám mây Amazon Redshift (Cloud Data Warehouse)
* **Amazon Redshift là gì?** Dịch vụ kho dữ liệu đám mây cấp độ Petabyte được quản lý hoàn toàn, phục vụ cho các tác vụ xử lý phân tích trực tuyến (**OLAP - Online Analytical Processing**) và các công cụ thông minh kinh doanh (**Business Intelligence - BI**).
* **Kiến trúc và Sức mạnh:**
  * Tốc độ truy vấn SQL nhanh gấp 10 lần các kho dữ liệu truyền thống nhờ hai kỹ thuật cốt lõi:
    1. *Lưu trữ theo cột (Columnar Storage):* Thay vì lưu trữ theo hàng như CSDL thông thường, Redshift lưu trữ theo từng cột dữ liệu. Kỹ thuật này giúp nén dữ liệu cực kỳ hiệu quả và giảm đáng kể dung lượng đĩa I/O khi thực hiện các phép toán tổng hợp (`SUM`, `AVG`, `COUNT`).
    2. *Xử lý song song hàng loạt (Massively Parallel Processing - MPP):* Phân phối tự động dữ liệu và câu truy vấn SQL lên toàn bộ các node máy chủ tính toán trong cụm (*cluster*) để thực thi song song đồng thời.
* **Cấu trúc Cụm Redshift (Cluster):**
  * *Leader Node:* Tiếp nhận kết nối từ client SQL/BI, phân tích câu truy vấn, tối ưu hóa kế hoạch thực thi và điều phối công việc cho các node con.
  * *Compute Nodes:* Các máy chủ thực thi truy vấn song song và lưu trữ dữ liệu thực tế.

#### F. Cơ sở dữ liệu quan hệ thế hệ mới Amazon Aurora
* **Amazon Aurora là gì?** Là công cụ CSDL quan hệ cấp doanh nghiệp do chính AWS thiết kế riêng cho môi trường đám mây, tương thích hoàn toàn 100% với **MySQL** và **PostgreSQL**.
* **Hiệu năng vượt trội:**
  * Nhanh gấp **5 lần** so với MySQL tiêu chuẩn.
  * Nhanh gấp **3 lần** so với PostgreSQL tiêu chuẩn trên cùng cấu hình phần cứng.
  * Chi phí chỉ bằng 1/10 so với các CSDL thương mại cấp doanh nghiệp truyền thống (như Oracle hay SQL Server).
* **Kiến trúc lưu trữ phân tán đột phá:**
  * **Tách rời tầng tính toán và lưu trữ:** Các node tính toán (*Compute instances*) tách biệt hoàn toàn với tầng lưu trữ dùng chung (*Shared Distributed Storage Layer*).
  * Tầng lưu trữ tự động mở rộng linh hoạt theo bước nhảy 10 GB lên đến **128 TB**.
  * **Độ bền dữ liệu cực cao:** Dữ liệu được tự động sao chép thành **6 bản sao phân bổ trải rộng trên 3 Vùng sẵn sàng (AZ)** (mỗi AZ chứa 2 bản sao).
  * Hệ thống có khả năng chịu đựng việc mất mát tới **2 bản sao** mà không làm gián đoạn khả năng GHI, và chịu mất **3 bản sao** mà không làm gián đoạn khả năng ĐỌC.
  * Hệ thống lưu trữ tự phục hồi (*Self-healing storage*): Liên tục quét và tự động sửa chữa các khối dữ liệu bị lỗi trong nền.
* **Mở rộng năng lực đọc với Aurora Replicas:**
  * Hỗ trợ tối đa **15 Aurora Read Replicas** (trong khi RDS MySQL chỉ hỗ trợ 5).
  * Độ trễ sao chép cực thấp (dưới 10 mili-giây) do tất cả các Read Replicas cùng đọc trực tiếp trên tầng lưu trữ phân tán dùng chung.

---

### 3. Danh mục các dịch vụ & công cụ AWS trong Mô-đun 8
| Tên Dịch vụ / Công cụ | Phân nhóm | Chức năng cốt lõi | Đặc điểm nổi bật & Trường hợp sử dụng |
| :--- | :--- | :--- | :--- |
| **Amazon Relational Database Service (RDS)** | Cơ sở dữ liệu | CSDL quan hệ được quản lý hoàn toàn | Hỗ trợ 6 DB engines, tính năng Multi-AZ và Read Replicas |
| **Amazon Aurora** | Cơ sở dữ liệu | CSDL quan hệ hiệu năng cao do AWS thiết kế | Tương thích MySQL/PostgreSQL, sao chép 6 bản trên 3 AZ, tối đa 15 replica |
| **Amazon DynamoDB** | Cơ sở dữ liệu | CSDL NoSQL Serverless khóa-giá trị & tài liệu | Trễ dưới 10ms ở mọi quy mô, lưu trên SSD, tự động mở rộng |
| **Amazon DynamoDB Accelerator (DAX)** | Cơ sở dữ liệu | Bộ nhớ đệm in-memory cho DynamoDB | Tăng tốc độ đọc dữ liệu lên mức micro-giây, giảm tải cho DynamoDB |
| **Amazon Redshift** | Cơ sở dữ liệu / Phân tích | Kho dữ liệu đám mây quy mô Petabyte | Lưu trữ dạng cột (Columnar), xử lý song song MPP, dùng cho BI/OLAP |
| **Amazon ElastiCache** | Cơ sở dữ liệu / Bộ nhớ đệm | Dịch vụ bộ đệm in-memory được quản lý | Hỗ trợ 2 engine mã nguồn mở phổ biến: Redis và Memcached |

---

### 4. Điểm cốt lõi cần ghi nhớ (Key Takeaways)
* **RDS Multi-AZ vs Read Replicas:**
  * Multi-AZ: Sao chép **đồng bộ** sang 1 Standby ở AZ khác -> Nhằm mục đích **Tính sẵn sàng cao (High Availability) và Tự động phục hồi lỗi (Failover)**.
  * Read Replicas: Sao chép **bất đồng bộ** tối đa 5 bản sao -> Nhằm mục đích **Mở rộng năng lực đọc (Performance / Read Scalability)**.
* **DynamoDB:** Là NoSQL Serverless, mở rộng ngang tự động, độ trễ < 10ms; Query theo Partition Key luôn hiệu quả hơn nhiều so với Scan.
* **Redshift:** Dành cho OLAP (phân tích dữ liệu lớn, Business Intelligence), lưu trữ theo cột và xử lý song song MPP.
* **Amazon Aurora:** Tương thích MySQL/PostgreSQL, tốc độ nhanh gấp 3-5 lần, tự động sao chép 6 bản trên 3 AZ, hỗ trợ tới 15 Read Replicas.

---


## PHẦN 9: MÔ-ĐUN 9 - KIẾN TRÚC ĐÁM MÂY
*(Module 9: Cloud Architecture & AWS Well-Architected Framework)*

### 1. Mục tiêu học phần (Module Objectives)
* Mô tả chi tiết khung kiến trúc chuẩn mực của AWS (**AWS Well-Architected Framework**) và **6 trụ cột cốt lõi**.
* Nắm vững các nguyên tắc thiết kế kiến trúc chuẩn mực (*Design Principles*) của từng trụ cột.
* Phân biệt rõ ràng khái niệm **Độ tin cậy (Reliability)** và **Tính sẵn sàng cao (High Availability)**, các chỉ số MTBF, MTTF, MTTR.
* Sử dụng công cụ **AWS Well-Architected Tool** để rà soát và đánh giá trạng thái kiến trúc hệ thống.
* Hiểu cách thức hoạt động của công cụ cố vấn **AWS Trusted Advisor** trên 5 khía cạnh tối ưu hóa.

---

### 2. Nội dung chi tiết trọng tâm (Detailed Breakdown)

#### A. Tổng quan về AWS Well-Architected Framework
* **AWS Well-Architected Framework là gì?** Là một tập hợp các phương pháp thực hành tốt nhất (*Best Practices*), nguyên tắc thiết kế và bộ câu hỏi đánh giá hướng dẫn các kiến trúc sư đám mây xây dựng hạ tầng an toàn, hiệu năng cao, linh hoạt và tối ưu chi phí.
* Giúp các tổ chức rà soát khối lượng công việc (*Workloads*), đối chiếu với các chuẩn mực kiến trúc của AWS và liên tục cải tiến hệ thống.
* **Sáu trụ cột của AWS Well-Architected Framework:**
  1. **Vận hành xuất sắc (Operational Excellence):**
     * *Trọng tâm:* Vận hành và giám sát hệ thống để tạo ra giá trị kinh doanh, đồng thời liên tục cải tiến các quy trình và thủ tục hỗ trợ.
     * *Nguyên tắc thiết kế:*
       * Thực hiện vận hành dưới dạng mã (*Perform operations as code - Infrastructure as Code*).
       * Thực hiện thường xuyên các thay đổi nhỏ, có thể đảo ngược và hoàn tác (*Make frequent, small, reversible changes*).
       * Thường xuyên tinh chỉnh và cải tiến các quy trình vận hành.
       * Dự đoán trước các tình huống lỗi (*Anticipate failure*).
       * Học hỏi từ tất cả các thất bại và sự cố vận hành.
  2. **Bảo mật (Security):**
     * *Trọng tâm:* Bảo vệ thông tin, dữ liệu, hệ thống và tài sản công nghệ, đồng thời giảm thiểu rủi ro thông qua đánh giá và các biện pháp phòng ngừa.
     * *Nguyên tắc thiết kế:*
       * Xây dựng nền tảng quản lý danh tính vững chắc (*Apply strong identity foundation - Least privilege*).
       * Kích hoạt khả năng truy vết và kiểm toán (*Enable traceability - CloudTrail, CloudWatch*).
       * Áp dụng bảo mật ở mọi tầng (*Apply security at all layers - Defense in depth*).
       * Tự động hóa các thực hành bảo mật tốt nhất.
       * Bảo vệ dữ liệu khi lưu trữ (*at rest*) và khi truyền tải (*in transit*).
       * Giữ con người tránh xa dữ liệu nhạy cảm (*Keep people away from data*).
       * Chuẩn bị sẵn sàng cho các sự cố bảo mật.
  3. **Độ tin cậy (Reliability):**
     * *Trọng tâm:* Bảo đảm hệ thống thực hiện đúng chức năng một cách chính xác, nhất quán vào thời điểm người dùng cần, và khả năng nhanh chóng phục hồi sau sự cố.
     * *Nguyên tắc thiết kế:*
       * Tự động phục hồi sau lỗi (*Automatically recover from failure*).
       * Kiểm thử quy trình khôi phục (*Test recovery procedures*).
       * Mở rộng theo chiều ngang để tăng tính sẵn sàng của toàn bộ hệ thống (*Scale horizontally*).
       * Ngừng việc phỏng đoán dung lượng (*Stop guessing capacity*).
       * Quản lý sự thay đổi thông qua tự động hóa.
  4. **Hiệu quả sử dụng tài nguyên (Performance Efficiency):**
     * *Trọng tâm:* Sử dụng hiệu quả tài nguyên tính toán và CNTT để đáp ứng yêu cầu của hệ thống, duy trì hiệu quả khi nhu cầu thay đổi và công nghệ phát triển.
     * *Nguyên tắc thiết kế:*
       * Phổ cập các công nghệ tiên tiến cho toàn bộ nhóm phát triển (*Democratize advanced technologies*).
       * Triển khai toàn cầu trong vài phút (*Go global in minutes*).
       * Sử dụng kiến trúc không máy chủ (*Use serverless architectures*).
       * Thử nghiệm thường xuyên hơn.
       * Xem xét tính cơ học (*Mechanical sympathy*).
  5. **Tối ưu chi phí (Cost Optimization):**
     * *Trọng tâm:* Tránh các chi phí không cần thiết và tối ưu hóa ngân sách tài chính của hệ thống.
     * *Nguyên tắc thiết kế:*
       * Triển khai quản lý tài chính đám mây (*Cloud Financial Management / FinOps*).
       * Áp dụng triệt để mô hình chi trả theo mức sử dụng (*Adopt a consumption model*).
       * Đo lường hiệu quả tổng thể của khối lượng công việc.
       * Ngừng chi tiêu tiền cho các công việc nặng nhọc quản trị trung tâm dữ liệu.
       * Phân tích và phân bổ chi phí minh bạch.
  6. **Tính bền vững (Sustainability):**
     * *Trọng tâm:* Giảm thiểu tác động môi trường của việc vận hành các khối lượng công việc trên đám mây (tiết kiệm năng lượng, giảm phát thải carbon).
     * *Nguyên tắc thiết kế:* Hiểu rõ tác động môi trường, tối đa hóa tỷ lệ sử dụng tài nguyên, ứng dụng công nghệ phần cứng hiệu quả hơn (như vi xử lý AWS Graviton), giảm thiểu việc di chuyển dữ liệu không cần thiết.

#### B. Công cụ AWS Well-Architected Tool
* Công cụ tự phục vụ miễn phí trên AWS Management Console.
* Cung cấp bảng câu hỏi rà soát chính thức theo 6 trụ cột của Well-Architected Framework, giúp doanh nghiệp đánh giá kiến trúc hiện tại, xác định các điểm rủi ro cao (*High Risk Issues - HRI*) và đưa ra lộ trình kế hoạch khắc phục.

#### C. Độ tin cậy (Reliability) và Tính sẵn sàng cao (High Availability)
* **Câu nói kinh điển của Werner Vogels (CTO của Amazon.com):**
  > *"Everything fails, all the time." (Mọi thứ đều có thể hỏng, vào bất cứ lúc nào.)*
  -> Kiến trúc sư phải luôn thiết kế hệ thống với tâm thế chấp nhận phần cứng sẽ hỏng hóc và xây dựng khả năng tự động ứng phó.
* **Độ tin cậy (Reliability):**
  * Thước đo khả năng hệ thống cung cấp đầy đủ chức năng vào thời điểm người dùng cần.
  * Đo lường bằng **Thời gian trung bình giữa các lần lỗi (Mean Time Between Failures - MTBF)**:
    $$	ext{MTBF} = 	ext{MTTF (Thời gian hoạt động đến khi hỏng)} + 	ext{MTTR (Thời gian sửa chữa và khôi phục)}$$
* **Tính sẵn sàng (Availability):**
  * Tỷ lệ phần trăm thời gian hệ thống hoạt động bình thường trên tổng thời gian hoạt động:
    $$	ext{Availability} = rac{	ext{Thời gian hoạt động bình thường (Uptime)}}{	ext{Tổng thời gian (Uptime + Downtime)}} = rac{	ext{MTTF}}{	ext{MTTF} + 	ext{MTTR}}$$
* **Các cấp độ sẵn sàng và "Số chữ số 9" (Ninety-nines):**
  * *99% (Hai số 9):* Thời gian gián đoạn tối đa **3 ngày 15 giờ/năm** (dành cho xử lý theo lô, môi trường dev).
  * *99.9% (Ba số 9):* Thời gian gián đoạn tối đa **8 giờ 45 phút/năm** (ứng dụng nội bộ công ty).
  * *99.99% (Bốn số 9):* Thời gian gián đoạn tối đa **52 phút 36 giây/năm** (hệ thống thương mại điện tử, sản xuất).
  * *99.999% (Năm số 9):* Thời gian gián đoạn tối đa **5 phút 15 giây/năm** (hệ thống ngân hàng, viễn thông, y tế tối quan trọng).
* **Hai yếu tố quyết định tính sẵn sàng cao:**
  * *Khả năng chịu lỗi (Fault Tolerance):* Hệ thống vẫn tiếp tục vận hành bình thường ngay cả khi một số thành phần phần cứng bị chết hoàn toàn nhờ kiến trúc dự phòng (*Redundancy*).
  * *Khả năng phục hồi (Resilience):* Khả năng tự động chữa lành và hồi phục trạng thái ban đầu sau khi gặp sự cố.

#### D. Công cụ cố vấn trực tuyến AWS Trusted Advisor
* **AWS Trusted Advisor là gì?** Là một công cụ trực tuyến tự động kiểm tra, rà soát toàn bộ tài nguyên AWS của tài khoản theo thời gian thực và cung cấp các khuyến nghị hữu ích để tối ưu hóa theo các thực hành tốt nhất của AWS.
* **Năm danh mục kiểm tra cốt lõi (5 Pillars of Trusted Advisor):**
  1. **Tối ưu chi phí (Cost Optimization):** Phát hiện các tài nguyên nhàn rỗi hoặc lãng phí (các instance EC2 chạy với mức CPU quá thấp, volume EBS không gắn vào máy chủ nào, địa chỉ Elastic IP không sử dụng, đề xuất mua Reserved Instances).
  2. **Hiệu năng (Performance):** Kiểm tra các giới hạn thông lượng, khuyến nghị cấu hình để tối đa hóa tốc độ đọc/ghi và băng thông mạng.
  3. **Bảo mật (Security):** Kiểm tra xem tài khoản Root đã bật MFA chưa, phát hiện các Security Group mở cổng nguy hiểm `0.0.0.0/0`, cảnh báo các Bucket S3 bị công khai ngoài Internet, kiểm tra chính sách mật khẩu IAM.
  4. **Khả năng chịu lỗi (Fault Tolerance):** Kiểm tra các volume EBS chưa được sao lưu Snapshot gần đây, kiểm tra CSDL RDS đã bật Multi-AZ chưa, kiểm tra phân bổ AZ của Auto Scaling.
  5. **Hạn mức dịch vụ (Service Limits):** Cảnh báo khi mức sử dụng tài nguyên trong tài khoản chạm ngưỡng **80% hạn mức tối đa** cho phép của dịch vụ tại một Region, giúp tránh bị gián đoạn khi mở rộng.
* **Hệ thống đèn báo trạng thái của Trusted Advisor:**
  * *Màu Xanh lục (Check mark):* Không phát hiện vấn đề nào, tài nguyên tuân thủ tốt.
  * *Màu Cam (Dấu chấm than):* Khuyến nghị cần xem xét tối ưu.
  * *Màu Đỏ (Dấu gạch chéo):* Vấn đề nghiêm trọng cần có hành động khắc phục ngay lập tức.

---

### 3. Danh mục các dịch vụ & công cụ AWS trong Mô-đun 9
| Tên Dịch vụ / Công cụ | Phân nhóm | Chức năng cốt lõi | Đặc điểm nổi bật & Trường hợp sử dụng |
| :--- | :--- | :--- | :--- |
| **AWS Well-Architected Tool** | Quản lý & Quản trị | Đánh giá trạng thái kiến trúc workload | Miễn phí, đo lường theo 6 trụ cột của Well-Architected |
| **AWS Trusted Advisor** | Quản lý & Quản trị | Quét và đưa ra khuyến nghị tối ưu tài nguyên | 5 khía cạnh: Chi phí, Hiệu năng, Bảo mật, Chịu lỗi, Hạn mức |
| **AWS Service Quotas** | Quản lý & Quản trị | Xem và quản lý hạn ngạch tài nguyên theo Region | Gửi yêu cầu nâng hạn ngạch máy chủ/tài nguyên trực tiếp |

---

### 4. Điểm cốt lõi cần ghi nhớ (Key Takeaways)
* **6 Trụ cột Well-Architected:** Vận hành xuất sắc, Bảo mật, Độ tin cậy, Hiệu quả sử dụng tài nguyên, Tối ưu chi phí, Tính bền vững.
* **Werner Vogels:** *"Everything fails, all the time"* - Thiết kế kiến trúc chấp nhận sự cố xảy ra để tự động phục hồi.
* **Độ tin cậy vs Tính sẵn sàng:** MTBF đo lường độ tin cậy; tính sẵn sàng đo bằng phần trăm thời gian uptime (99.99% = 52 phút downtime/năm).
* **AWS Trusted Advisor:** 5 danh mục (Chi phí, Hiệu năng, Bảo mật, Khả năng chịu lỗi, Hạn mức dịch vụ). Gói Basic/Developer được kiểm tra 7 mục cốt lõi; gói Business/Enterprise được kiểm tra toàn bộ.

---


## PHẦN 10: MÔ-ĐUN 10 - TỰ ĐỘNG MỞ RỘNG VÀ GIÁM SÁT
*(Module 10: Automatic Scaling and Monitoring)*

### 1. Mục tiêu học phần (Module Objectives)
* Hiểu cách thức phân phối lưu lượng truy cập mạng và ứng dụng bằng dịch vụ **Elastic Load Balancing (ELB)**.
* Phân biệt rõ các loại bộ cân bằng tải: **Application Load Balancer (ALB)**, **Network Load Balancer (NLB)**, và **Classic Load Balancer (CLB)**.
* Nắm vững cơ chế giám sát tài nguyên và ứng dụng theo thời gian thực với **Amazon CloudWatch**: Metrics, Alarms, Logs, Dashboards.
* Làm chủ giải pháp tự động mở rộng tài nguyên máy chủ **Amazon EC2 Auto Scaling**: Nhóm Auto Scaling, Launch Template, các chính sách mở rộng.
* Phân tích kiến trúc phối hợp kinh điển kết hợp giữa ELB, CloudWatch và Auto Scaling để xây dựng một hệ thống tự động co giãn và có tính sẵn sàng cao (*High Availability & Elastic Architecture*).

---

### 2. Nội dung chi tiết trọng tâm (Detailed Breakdown)

#### A. Dịch vụ cân bằng tải Elastic Load Balancing (ELB)
* **Elastic Load Balancing là gì?** Là dịch vụ được quản lý hoàn toàn, tự động phân phối đồng đều lưu lượng truy cập ứng dụng hoặc lưu lượng mạng đến nhiều đích (*Targets*) như các máy ảo Amazon EC2, Container, địa chỉ IP hoặc hàm AWS Lambda trên một hoặc nhiều Vùng sẵn sàng (AZ).
* **Nguyên lý hoạt động:**
  * ELB đóng vai trò là điểm tiếp nhận duy nhất cho người dùng bên ngoài Internet.
  * Tự động điều chỉnh dung lượng xử lý theo khối lượng lưu lượng truy cập đến.
  * Tách rời việc giao tiếp trực tiếp giữa người dùng và máy chủ backend, tăng cường bảo mật.
* **Kiểm tra tình trạng sức khỏe (Health Checks):**
  * ELB liên tục gửi các yêu cầu kiểm tra tình trạng tới từng target đã đăng ký.
  * Chỉ điều hướng lưu lượng đến các đích hoạt động tốt (*Healthy Targets*).
  * Tự động dừng gửi lưu lượng đến các đích gặp sự cố (*Unhealthy Targets*) cho đến khi chúng khỏe mạnh trở lại.
* **Ba loại bộ cân bằng tải chính của ELB:**
  1. **Bộ cân bằng tải ứng dụng (Application Load Balancer - ALB):**
     * Hoạt động ở **Tầng 7 của mô hình OSI (Application Layer)**.
     * Hỗ trợ giao thức HTTP và HTTPS.
     * **Định tuyến thông minh theo nội dung yêu cầu:**
       * *Path-based routing:* Điều hướng dựa trên đường dẫn URL (ví dụ: `/api` gửi đến cụm máy chủ API, `/images` gửi đến cụm máy chủ hình ảnh).
       * *Host-based routing:* Điều hướng dựa trên tên miền máy chủ (ví dụ: `app.example.com` và `shop.example.com` vào các target group khác nhau).
       * Điều hướng theo HTTP headers, phương thức yêu cầu (*Request method*), query strings.
     * Tối ưu hóa tuyệt đối cho kiến trúc **Microservices** và ứng dụng chạy trong **Container** (hỗ trợ chuyển tiếp lưu lượng đến nhiều cổng khác nhau trên cùng một EC2 instance).
     * Hỗ trợ chấm dứt kết nối SSL/TLS và tích hợp xác thực người dùng.
  2. **Bộ cân bằng tải mạng (Network Load Balancer - NLB):**
     * Hoạt động ở **Tầng 4 của mô hình OSI (Transport Layer)**.
     * Hỗ trợ các giao thức TCP, UDP và TLS.
     * Cung cấp hiệu năng cực kỳ cao với **độ trễ siêu thấp** (tính bằng micro-giây).
     * Có khả năng xử lý hàng triệu yêu cầu mỗi giây với các đợt lưu lượng truy cập tăng đột biến, dữ dội và khó dự đoán.
     * **Cung cấp địa chỉ IP tĩnh (Static IP / Elastic IP):** Mỗi Vùng sẵn sàng (AZ) được gán một địa chỉ IP cố định duy nhất, rất hữu ích cho các ứng dụng yêu cầu whitelist địa chỉ IP cố định từ phía client.
  3. **Bộ cân bằng tải cổ điển (Classic Load Balancer - CLB):**
     * Thế hệ cũ, hoạt động ở cả Tầng 4 và Tầng 7, chủ yếu phục vụ các ứng dụng cũ chạy trên môi trường EC2-Classic (AWS khuyến nghị chuyển sang dùng ALB hoặc NLB).
* **Giám sát ELB:** Tích hợp với Amazon CloudWatch để theo dõi số lượng yêu cầu, độ trễ và các lỗi HTTP 4xx, 5xx; hỗ trợ ghi nhật ký truy cập (*Access Logs*) chi tiết vào Amazon S3.

#### B. Dịch vụ giám sát toàn diện Amazon CloudWatch
* **Amazon CloudWatch là gì?** Là dịch vụ giám sát và quan sát (*Monitoring and Observability*) theo thời gian thực dành cho tài nguyên AWS và các ứng dụng vận hành trên AWS.
* **Bốn thành phần cốt lõi của CloudWatch:**
  1. **Chỉ số giám sát (CloudWatch Metrics):**
     * Là các biến số đo lường hiệu năng của hệ thống theo chu kỳ thời gian (được định danh bởi *Namespace*, *Metric Name*, *Dimensions*, và *Timestamp*).
     * *Chỉ số mặc định của EC2 (Default Metrics):* CPU Utilization, Disk Read/Write Ops, Network In/Out (thu thập mỗi 5 phút với giám sát cơ bản, hoặc mỗi 1 phút với giám sát chi tiết).
     * **Lưu ý đặc biệt:** Mặc định CloudWatch **không thu thập chỉ số sử dụng Bộ nhớ (RAM/Memory Utilization)** và dung lượng đĩa trống vì các chỉ số này nằm sâu bên trong Hệ điều hành khách. Muốn theo dõi RAM, người dùng bắt buộc phải cài đặt **CloudWatch Agent** vào trong hệ điều hành máy ảo.
     * *Chỉ số tùy chỉnh (Custom Metrics):* Cho phép ứng dụng tự gửi các số liệu nghiệp vụ riêng vào CloudWatch qua API.
  2. **Cảnh báo tự động (CloudWatch Alarms):**
     * Theo dõi giá trị của một metric so với một ngưỡng định trước (*Threshold*) trong một khoảng thời gian nhất định.
     * *Ba trạng thái của Alarm:*
       * `OK`: Chỉ số nằm trong giới hạn bình thường cho phép.
       * `ALARM`: Chỉ số đã vượt quá ngưỡng cảnh báo định trước.
       * `INSUFFICIENT_DATA`: Chưa thu thập đủ dữ liệu để đánh giá tình trạng.
     * *Các hành động có thể kích hoạt khi rơi vào trạng thái ALARM:*
       * Gửi thông báo tự động tới người quản trị qua **Amazon SNS** (email, SMS).
       * Kích hoạt chính sách mở rộng hoặc thu hẹp của **Amazon EC2 Auto Scaling**.
       * Thực thi các hành động trên máy chủ EC2 (Dừng - Stop, Khởi động lại - Reboot, Xóa - Terminate, hoặc Phục hồi - Recover máy chủ khi lỗi phần cứng).
  3. **Nhật ký hệ thống (CloudWatch Logs):**
     * Tập trung hóa việc thu thập, lưu trữ, giám sát và phân tích các tệp nhật ký (*Log files*) từ máy chủ EC2, ứng dụng, AWS CloudTrail, VPC Flow Logs, Route 53 DNS logs.
     * Cho phép tìm kiếm lỗi và lọc thông tin nhanh chóng qua cú pháp bộ lọc hoặc CloudWatch Logs Insights.
  4. **Bảng điều khiển trực quan (CloudWatch Dashboards):**
     * Cho phép tạo các trang hiển thị biểu đồ đồ họa tùy biến, tập hợp nhiều chỉ số quan trọng từ nhiều Region khác nhau trên một màn hình tập trung duy nhất.

#### C. Dịch vụ tự động co giãn Amazon EC2 Auto Scaling
* **Mục đích:** Giúp duy trì tính sẵn sàng của ứng dụng bằng cách tự động bổ sung (*Scale out*) hoặc loại bỏ (*Scale in*) các phiên bản EC2 instance dựa trên các điều kiện và chính sách định trước.
* **Lợi ích:**
  * Đáp ứng hoàn hảo sự biến động của lưu lượng truy cập (ví dụ lưu lượng tăng vọt vào ngày Black Friday và giảm mạnh vào ban đêm).
  * Tự động phát hiện và thay thế các instance suy giảm hoạt động hoặc bị lỗi (*Unhealthy Instances*) để duy trì số lượng máy chủ khỏe mạnh mong muốn.
  * Tối ưu hóa chi phí: Chỉ chạy số lượng máy chủ vừa đủ với nhu cầu thực tế, không lãng phí tài nguyên nhàn rỗi.
* **Ba thành phần cấu hình chính của EC2 Auto Scaling:**
  1. **Khởi chạy cái gì? (*What to launch?*):**
     * Được định nghĩa bằng **Launch Template** (khuyến nghị) hoặc *Launch Configuration* (cũ).
     * Chỉ định rõ: ID của AMI, Loại instance (ví dụ t3.micro), Cặp khóa SSH, Nhóm bảo mật (Security Groups), Cấu hình lưu trữ (EBS) và Tập lệnh User Data.
  2. **Khởi chạy ở đâu? (*Where to launch?*):**
     * Chỉ định mạng VPC và các **Subnets nằm trên nhiều Vùng sẵn sàng (Multi-AZ)** để đảm bảo tính sẵn sàng cao khi mở rộng.
  3. **Khi nào khởi chạy và mở rộng như thế nào? (*When to launch?*):**
     * Cấu hình quy mô nhóm (*Capacity limits*):
       * *Minimum Capacity:* Số lượng instance tối thiểu luôn luôn phải duy trì hoạt động.
       * *Maximum Capacity:* Số lượng instance tối đa không được phép vượt qua (để kiểm soát trần chi phí).
       * *Desired Capacity:* Số lượng instance mong muốn hệ thống luôn duy trì ở trạng thái bình thường.
* **Các loại chính sách mở rộng (Scaling Policies):**
  * *Manual Scaling (Mở rộng thủ công):* Người quản trị tự tay thay đổi giá trị Desired Capacity trên console.
  * *Scheduled Scaling (Mở rộng theo lịch trình):* Tự động tăng hoặc giảm số lượng máy chủ theo thời gian đã biết trước (ví dụ tăng máy chủ vào 8 giờ sáng thứ Hai và giảm máy chủ vào tối thứ Sáu).
  * *Dynamic Scaling (Mở rộng động theo tải):*
    * *Target Tracking Scaling:* Tự động điều chỉnh số lượng máy chủ để duy trì một chỉ số mục tiêu cụ thể (ví dụ: tự động tăng/giảm máy để giữ mức sử dụng CPU trung bình của cụm ở mức 50%).
    * *Simple / Step Scaling:* Mở rộng theo từng bước khi có cảnh báo CloudWatch Alarm kích hoạt (ví dụ: nếu CPU > 70% thì thêm 1 instance; nếu CPU > 85% thì thêm ngay 3 instance; nếu CPU < 25% thì bớt 1 instance).
  * *Predictive Scaling (Mở rộng dự đoán):* Sử dụng thuật toán Machine Learning để phân tích xu hướng lưu lượng trong lịch sử và chủ động mở rộng tài nguyên trước khi tải tăng.
* **AWS Auto Scaling (Tổng thể):** Dịch vụ cấp cao hơn giúp thống nhất việc giám sát và tự động mở rộng trên nhiều loại tài nguyên khác nhau của AWS (EC2 Auto Scaling groups, ECS Tasks, DynamoDB Read/Write Capacity, Aurora Replicas) thông qua một giao diện tập trung duy nhất.

#### D. Kiến trúc phối hợp kinh điển: Tính sẵn sàng cao & Tự động co giãn
Mô-đun 10 tổng kết bằng mô hình kiến trúc chuẩn mực của một ứng dụng web cấp doanh nghiệp trên AWS:
1. Người dùng gửi yêu cầu tới tên miền qua **Amazon Route 53**.
2. Nội dung tĩnh được tối ưu hóa phân phối qua mạng CDN **Amazon CloudFront** tại các Edge Locations.
3. Yêu cầu động được chuyển qua **Internet Gateway** tới **Application Load Balancer (ALB)** đặt tại Public Subnets.
4. ALB kiểm tra sức khỏe và phân phối đồng đều các yêu cầu HTTP/HTTPS tới các máy chủ web EC2 nằm trong các Private Subnets trải rộng trên **ít nhất 2 Availability Zones**.
5. Cụm máy chủ EC2 được quản lý bởi **Amazon EC2 Auto Scaling Group**, tự động co giãn dựa trên cảnh báo mức CPU từ **Amazon CloudWatch**.
6. Tầng ứng dụng kết nối tới CSDL quan hệ **Amazon RDS Multi-AZ** (có một Primary DB phục vụ đọc/ghi tại AZ-1 và một Standby DB đồng bộ sẵn sàng failover tại AZ-2).
7. Hệ thống đạt trạng thái: **Khả năng chịu lỗi cao**, **Tự động phục hồi khi có sự cố**, và **Tối ưu chi phí tối đa theo nhu cầu thực tế**.

---

### 3. Danh mục các dịch vụ & công cụ AWS trong Mô-đun 10
| Tên Dịch vụ / Công cụ | Phân nhóm | Chức năng cốt lõi | Đặc điểm nổi bật & Trường hợp sử dụng |
| :--- | :--- | :--- | :--- |
| **Elastic Load Balancing (ELB)** | Mạng & Tính toán | Phân phối lưu lượng tự động đến nhiều máy chủ | Kiểm tra sức khỏe, cân bằng tải đa AZ, chống tắc nghẽn |
| **Application Load Balancer (ALB)** | Mạng & Tính toán | Bộ cân bằng tải Tầng 7 (HTTP/HTTPS) | Định tuyến theo URL path, host, hỗ trợ Microservices/Container |
| **Network Load Balancer (NLB)** | Mạng & Tính toán | Bộ cân bằng tải Tầng 4 (TCP/UDP) hiệu năng cao | Độ trễ siêu thấp (microsecond), cấp Static IP cố định theo AZ |
| **Amazon CloudWatch** | Quản lý & Giám sát | Giám sát tài nguyên và ứng dụng thời gian thực | Thu thập metrics, đặt cảnh báo Alarm, quản lý tập trung Logs |
| **Amazon EC2 Auto Scaling** | Tính toán / Mở rộng | Tự động tăng/giảm số lượng phiên bản máy ảo EC2 | Duy trì Desired Capacity, thay thế máy chủ lỗi, tối ưu chi phí |
| **AWS Auto Scaling** | Quản lý & Mở rộng | Tự động mở rộng quy mô đa dịch vụ tập trung | Đồng bộ mở rộng cho EC2, ECS, DynamoDB, Aurora |
| **Amazon Simple Notification Service (SNS)** | Tích hợp ứng dụng | Dịch vụ gửi thông báo đẩy Pub/Sub | Gửi email/SMS cảnh báo cho người quản trị khi CloudWatch Alarm báo động |

---

### 4. Điểm cốt lõi cần ghi nhớ (Key Takeaways)
* **Phân biệt Load Balancer:** ALB hoạt động ở Tầng 7 (định tuyến theo URL path/host); NLB hoạt động ở Tầng 4 (hiệu năng cực cao, độ trễ micro-giây, cung cấp Elastic IP cố định).
* **ELB Health Checks:** Luôn tự động cô lập máy chủ bị lỗi và chỉ gửi lưu lượng đến máy chủ khỏe mạnh.
* **CloudWatch Metrics:** Mặc định không theo dõi RAM của EC2 (phải cài CloudWatch Agent để lấy dữ liệu RAM).
* **CloudWatch Alarm Actions:** Có thể gửi email qua SNS, kích hoạt EC2 Auto Scaling, hoặc thực hiện hành động trên máy chủ EC2 (Reboot/Stop/Terminate/Recover).
* **EC2 Auto Scaling:** Đảm bảo tính sẵn sàng và tối ưu chi phí. 3 yếu tố: Launch Template (khởi chạy cái gì), Subnets đa AZ (ở đâu), Min/Max/Desired Capacity & Scaling Policy (khi nào).

---


## BẢNG TỔNG KẾT MA TRẬN CÁC DỊCH VỤ AWS THEO NHÓM

Bảng ma trận dưới đây tổng hợp toàn bộ các dịch vụ và công cụ AWS xuất hiện xuyên suốt 10 học phần của khóa học, giúp người học dễ dàng tra cứu nhanh chức năng, mô hình dịch vụ và học phần tương ứng:

| Nhóm Dịch vụ | Tên Dịch vụ AWS | Mô hình Dịch vụ | Chức năng chính & Khái niệm cốt lõi | Xuất hiện ở Học phần |
| :--- | :--- | :--- | :--- | :---: |
| **Tính toán (Compute)** | **Amazon EC2** | IaaS | Cung cấp máy ảo có thể mở rộng trên đám mây | Module 1, 3, 6, 10 |
| | **AWS Lambda** | Serverless / FaaS | Chạy code phản hồi theo sự kiện, tính phí theo mili-giây | Module 1, 3, 6 |
| | **AWS Elastic Beanstalk** | PaaS | Triển khai và quản trị ứng dụng web tự động | Module 1, 3, 6 |
| | **Amazon ECS** | Container | Điều phối container Docker độc quyền của AWS | Module 3, 6 |
| | **Amazon EKS** | Container | Quản lý cụm Kubernetes chuẩn mở trên AWS | Module 3, 6 |
| | **AWS Fargate** | Serverless Container | Chạy container không cần quản lý máy chủ EC2 | Module 3, 6 |
| | **Amazon ECR** | Container Registry | Kho lưu trữ và quản lý Docker container images | Module 3, 6 |
| | **Amazon EC2 Auto Scaling** | Tự động mở rộng | Tự động thêm/bớt máy ảo EC2 theo nhu cầu tải | Module 3, 6, 10 |
| **Lưu trữ (Storage)** | **Amazon S3** | Object Storage | Lưu trữ đối tượng vô hạn, độ bền 11 số 9 | Module 3, 7 |
| | **Amazon S3 Glacier** | Cold Storage | Lưu trữ dữ liệu kho lạnh dài hạn với chi phí thấp nhất | Module 3, 7 |
| | **Amazon EBS** | Block Storage | Ổ đĩa ảo cấp khối gắn vào máy chủ EC2 (1 AZ) | Module 3, 6, 7 |
| | **Amazon EFS** | File Storage | Hệ thống tệp chia sẻ mạng cho Linux (NFSv4, đa AZ) | Module 3, 7 |
| | **AWS Snow Family** | Di chuyển vật lý | Vận chuyển dữ liệu lớn bằng thiết bị phần cứng chuyên dụng | Module 7 |
| **Cơ sở dữ liệu (Database)** | **Amazon RDS** | Managed SQL | CSDL quan hệ được quản lý (Multi-AZ, Read Replicas) | Module 3, 8 |
| | **Amazon Aurora** | High-performance SQL | CSDL quan hệ hiệu năng cao tương thích MySQL/PostgreSQL | Module 3, 8 |
| | **Amazon DynamoDB** | Managed NoSQL | CSDL NoSQL Serverless khóa-giá trị, độ trễ < 10ms | Module 3, 8 |
| | **Amazon DynamoDB DAX** | In-memory Cache | Bộ nhớ đệm tăng tốc độ đọc DynamoDB lên micro-giây | Module 8 |
| | **Amazon Redshift** | Data Warehouse | Kho dữ liệu đám mây quy mô Petabyte, OLAP, MPP | Module 3, 8 |
| | **Amazon ElastiCache** | In-memory Cache | Bộ đệm in-memory được quản lý (Redis / Memcached) | Module 8 |
| **Mạng & Phân phối (Networking)** | **Amazon VPC** | Mạng riêng ảo | Mạng ảo cô lập logic, kiểm soát Subnet, Route Table | Module 1, 3, 5 |
| | **Internet Gateway (IGW)** | Cổng kết nối | Cho phép Public Subnet kết nối hai chiều với Internet | Module 5 |
| | **NAT Gateway** | Cổng chuyển đổi IP | Cho phép Private Subnet kết nối ra Internet an toàn | Module 5 |
| | **Elastic Load Balancing (ELB)**| Cân bằng tải | Phân phối lưu lượng tự động đến nhiều máy chủ (ALB, NLB) | Module 3, 5, 10 |
| | **Amazon CloudFront** | CDN | Mạng phân phối nội dung toàn cầu tại Edge Locations | Module 3, 5 |
| | **Amazon Route 53** | DNS Đám mây | Phân giải tên miền, kiểm tra sức khỏe và định tuyến | Module 3, 5 |
| | **AWS Direct Connect** | Kết nối mạng vật lý | Tuyến cáp quang riêng biệt từ on-premises tới AWS | Module 3, 5 |
| | **AWS Site-to-Site VPN** | Kết nối mạng ảo | Kết nối mạng mã hóa IPsec qua Internet công cộng | Module 3, 5 |
| | **VPC Endpoints / PrivateLink**| Kết nối dịch vụ | Kết nối riêng tư tới dịch vụ AWS không qua Internet | Module 5 |
| | **AWS Transit Gateway** | Bộ định tuyến trung tâm | Kết nối mạng mô hình Hub-and-Spoke cho hàng ngàn VPC | Module 3, 5 |
| **Bảo mật & Tuân thủ (Security)** | **AWS IAM** | Quản lý định danh | Quản lý người dùng, nhóm, vai trò và chính sách JSON | Module 1, 3, 4 |
| | **AWS Organizations** | Quản lý đa tài khoản | Hợp nhất tài khoản, áp dụng chính sách SCPs | Module 2, 4 |
| | **AWS KMS** | Quản lý khóa mã hóa | Tạo và quản lý khóa mã hóa dữ liệu chuẩn AES-256 | Module 3, 4 |
| | **AWS Shield** | Chống DDoS | Bảo vệ ứng dụng chống tấn công DDoS (Standard & Advanced)| Module 3, 4 |
| | **AWS WAF** | Tường lửa Web | Lọc lưu lượng web độc hại (chống SQL Injection, XSS) | Module 4, 5 |
| | **Amazon Cognito** | Xác thực người dùng | Quản lý đăng ký, đăng nhập và phân quyền cho web/app | Module 3, 4 |
| | **AWS Certificate Manager** | Quản lý chứng chỉ | Cấp phát và gia hạn chứng chỉ SSL/TLS miễn phí | Module 4, 5 |
| | **AWS Artifact** | Báo cáo tuân thủ | Cổng tải báo cáo kiểm toán bảo mật quốc tế của AWS | Module 3, 4 |
| **Quản trị & Giám sát (Management)**| **Amazon CloudWatch** | Giám sát hệ thống | Thu thập Metrics, đặt Alarms, quản lý Logs và Dashboards | Module 3, 6, 10 |
| | **AWS CloudTrail** | Kiểm toán hành động | Ghi nhật ký toàn bộ lệnh gọi API trong tài khoản AWS | Module 3, 4 |
| | **AWS Config** | Kiểm toán cấu hình | Theo dõi lịch sử thay đổi cấu hình và đánh giá tuân thủ | Module 3, 4 |
| | **AWS Trusted Advisor** | Cố vấn tối ưu | Khuyến nghị tối ưu: Chi phí, Hiệu năng, Bảo mật, Chịu lỗi | Module 2, 3, 9 |
| | **AWS Well-Architected Tool** | Đánh giá kiến trúc | Rà soát trạng thái kiến trúc theo 6 trụ cột chuẩn mực | Module 3, 9 |
| **Quản lý Chi phí (Cost Management)**| **AWS Pricing Calculator** | Dự toán chi phí | Ước tính chi phí giải pháp đám mây trước khi triển khai | Module 2 |
| | **AWS Billing Dashboard** | Thanh toán | Xem chi phí tháng trước, tháng hiện tại và dự báo | Module 2 |
| | **AWS Cost Explorer** | Phân tích chi phí | Trực quan hóa và dự báo xu hướng chi phí theo thời gian | Module 2, 3 |
| | **AWS Budgets** | Quản lý ngân sách | Thiết lập hạn mức ngân sách và tự động gửi cảnh báo | Module 2, 3 |
| | **AWS Cost & Usage Report** | Báo cáo chi tiết | Báo cáo chi tiết nhất mức sử dụng, tích hợp với Athena | Module 2, 3 |
| **Khung chuyển dịch (Frameworks)** | **AWS Cloud Adoption Framework**| Khung chuyển đổi | Hướng dẫn chuyển đổi số theo 6 góc nhìn (Perspectives) | Module 1 |
| | **AWS Well-Architected Framework**| Khung kiến trúc | 6 trụ cột thiết kế kiến trúc chuẩn mực trên đám mây | Module 9 |

---
*Tài liệu tóm tắt được hoàn thành dựa trên bộ giáo trình và bài giảng chuẩn của AWS Academy Cloud Foundations.*
