"use client";

import { MoreVertical, Trash2 } from "lucide-react";
import { Menu, MenuContent, MenuItem, MenuLine, MenuLink, MenuTrigger } from "@/components/ui/menu";
import type { RowAction } from "./types";

export function RowMenu({ name, actions, onRemove }: { name: string; actions: RowAction[]; onRemove?: () => void }) {
  return (
    <Menu modal={false}>
      <MenuTrigger className="nav-btn" aria-label={`Actions for ${name}`}><MoreVertical size={16} aria-hidden="true" /></MenuTrigger>
      <MenuContent align="end">
        {actions.map((a) => (a.href
          ? <MenuLink key={a.label} href={a.href} external={a.external}><a.icon aria-hidden="true" />{a.label}</MenuLink>
          : <MenuItem key={a.label} onSelect={a.onSelect}><a.icon aria-hidden="true" />{a.label}</MenuItem>))}
        {onRemove && actions.length > 0 && <MenuLine />}
        {onRemove && <MenuItem tone="danger" onSelect={onRemove}><Trash2 aria-hidden="true" />Delete</MenuItem>}
      </MenuContent>
    </Menu>
  );
}
