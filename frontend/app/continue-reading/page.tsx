import { ContinueReadingView } from "@/components/public/personal";
import { ServerHistory } from "@/components/member/server-history";
export const metadata = { title: "Continue reading" };
export default function Page() { return <ServerHistory guest={<ContinueReadingView />} />; }
