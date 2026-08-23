"use client";

import { IconSearch } from "./Icons";

type Props = {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
};

export default function SearchBar({
  value,
  onChange,
  placeholder = "Cerca un modello…",
}: Props) {
  return (
    <div className="search">
      <IconSearch />
      <input
        type="search"
        value={value}
        placeholder={placeholder}
        onChange={(event) => onChange(event.target.value)}
        aria-label="Cerca un modello"
      />
    </div>
  );
}
