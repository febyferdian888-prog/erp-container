"use client";

import { ChevronDown, Filter, Layers, Search, X } from "lucide-react";
import { Menu, MenuCheck, MenuContent, MenuLabel, MenuTrigger } from "@/components/ui/menu";
import type { FilterSection, GroupBy, Row } from "./types";
import type { View } from "./use-view";

interface Props<T extends Row> {
  view: View;
  patch: (change: Partial<View>) => void;
  toggle: (key: string) => void;
  sections: FilterSection<T>[];
  groups: GroupBy<T>[];
  hint: string;
  noun: string;
}

export function SearchBar<T extends Row>({ view, patch, toggle, sections, groups, hint, noun }: Props<T>) {
  const facets = sections
    .map((s) => ({ label: s.label, active: s.options.filter((o) => view.on.includes(o.key)) }))
    .filter((s) => s.active.length > 0);
  const group = groups.find((g) => g.key === view.group);
  const without = (keys: string[]) => patch({ on: view.on.filter((k) => !keys.includes(k)) });

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Escape" && view.q) patch({ q: "" });
    if (e.key !== "Backspace" || view.q) return;
    if (group) patch({ group: "" });
    else if (view.on.length) patch({ on: view.on.slice(0, -1) });
  };

  return (
    <div className="sb" role="search">
      <Search aria-hidden="true" />
      {facets.map((facet) => {
        const names = facet.active.map((o) => o.label).join(" or ");
        return (
          <span key={facet.label} className="facet">
            <span className="facet-icon"><Filter aria-hidden="true" /></span>
            <span className="facet-text" title={`${facet.label}: ${names}`}>{names}</span>
            <button type="button" aria-label={`Remove filter ${names}`} onClick={() => without(facet.active.map((o) => o.key))}><X aria-hidden="true" /></button>
          </span>
        );
      })}
      {group && (
        <span className="facet">
          <span className="facet-icon"><Layers aria-hidden="true" /></span>
          <span className="facet-text">By {group.label.toLowerCase()}</span>
          <button type="button" aria-label={`Remove group ${group.label}`} onClick={() => patch({ group: "" })}><X aria-hidden="true" /></button>
        </span>
      )}
      <input
        type="search"
        value={view.q}
        onChange={(e) => patch({ q: e.target.value })}
        onKeyDown={onKeyDown}
        placeholder={facets.length || group ? "Search" : hint}
        aria-label={`Search ${noun}`}
        autoComplete="off"
        spellCheck={false}
      />
      {(sections.length > 0 || groups.length > 0) && (
        <Menu modal={false}>
          <MenuTrigger className="sb-toggle" aria-label="Filters and groups"><span>Filters</span><ChevronDown aria-hidden="true" /></MenuTrigger>
          <MenuContent align="end" className="filter-panel">
            <div>
              {sections.map((section) => (
                <div key={section.label} role="group" aria-label={section.label}>
                  <MenuLabel>{section.label}</MenuLabel>
                  {section.options.map((o) => (
                    <MenuCheck key={o.key} checked={view.on.includes(o.key)} onCheckedChange={() => toggle(o.key)} onSelect={(e) => e.preventDefault()}>{o.label}</MenuCheck>
                  ))}
                </div>
              ))}
            </div>
            <div role="group" aria-label="Group">
              <MenuLabel>Group by</MenuLabel>
              {groups.map((g) => (
                <MenuCheck key={g.key} checked={view.group === g.key} onCheckedChange={() => patch({ group: view.group === g.key ? "" : g.key })} onSelect={(e) => e.preventDefault()}>{g.label}</MenuCheck>
              ))}
            </div>
          </MenuContent>
        </Menu>
      )}
    </div>
  );
}
