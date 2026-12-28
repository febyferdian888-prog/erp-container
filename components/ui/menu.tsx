"use client";

import * as Dropdown from "@radix-ui/react-dropdown-menu";
import Link from "next/link";
import { cn } from "@/lib/utils";

export const Menu = Dropdown.Root;
export const MenuTrigger = Dropdown.Trigger;

export function MenuContent({ className, align = "start", ...props }: React.ComponentProps<typeof Dropdown.Content>) {
  return (
    <Dropdown.Portal>
      <Dropdown.Content className={cn("menu", className)} align={align} sideOffset={4} collisionPadding={8} {...props} />
    </Dropdown.Portal>
  );
}

export function MenuItem({ tone, className, ...props }: React.ComponentProps<typeof Dropdown.Item> & { tone?: "danger" }) {
  return <Dropdown.Item className={cn("menu-item", className)} data-tone={tone} {...props} />;
}

export function MenuLink({ href, external, children, ...props }: { href: string; external?: boolean; children: React.ReactNode } & React.AriaAttributes) {
  return (
    <Dropdown.Item asChild className="menu-item">
      {external ? <a href={href} target="_blank" rel="noopener noreferrer" {...props}>{children}</a> : <Link href={href} {...props}>{children}</Link>}
    </Dropdown.Item>
  );
}

export function MenuCheck({ className, ...props }: React.ComponentProps<typeof Dropdown.CheckboxItem>) {
  return <Dropdown.CheckboxItem className={cn("menu-item", className)} {...props} />;
}

export const MenuLabel = ({ children }: { children: React.ReactNode }) => <Dropdown.Label className="menu-label">{children}</Dropdown.Label>;
export const MenuLine = () => <Dropdown.Separator className="menu-line" />;
