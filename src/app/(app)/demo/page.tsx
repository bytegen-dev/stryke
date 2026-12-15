import { Suspense } from "react";
import { EnterDemo } from "@/components/demo/DemoSwitch";

export default function DemoPage() {
  return (
    <Suspense>
      <EnterDemo />
    </Suspense>
  );
}
