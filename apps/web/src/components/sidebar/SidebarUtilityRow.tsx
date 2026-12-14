import type { ReactNode } from "react";
import { SidebarMenu } from "../ui/sidebar";

export function SidebarUtilityRow({
  actions,
  children,
}: {
  actions: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="flex items-center gap-1 @max-[14.5rem]:has-[[data-host-pressure]]:[&_[data-size=icon]]:max-w-6">
      <SidebarMenu className="w-auto shrink-0 flex-row items-center">{children}</SidebarMenu>
      <SidebarMenu className="min-w-min flex-1 flex-row items-center justify-end empty:hidden *:ms-0">
        {actions}
      </SidebarMenu>
    </div>
  );
}
