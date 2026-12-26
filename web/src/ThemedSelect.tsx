import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Check, ChevronDown } from "lucide-react";
import { useT } from "./i18n";

export interface SelectOption {
  value: string;
  label: string;
  icon?: ReactNode;
  description?: string;
  disabled?: boolean;
}

export function ThemedSelect({
  id,
  label,
  value,
  options,
  onChange,
  icon,
  disabled = false,
  placeholder,
  className = "",
  align = "left",
}: {
  id?: string;
  label: string;
  value: string;
  options: SelectOption[];
  onChange: (value: string) => void;
  icon?: ReactNode;
  disabled?: boolean;
  placeholder?: string;
  className?: string;
  align?: "left" | "right";
}) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [flipRight, setFlipRight] = useState(align === "right");
  const [activeIdx, setActiveIdx] = useState(-1);
  const wrapRef = useRef<HTMLDivElement>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const listId = useId();

  const selected = options.find((o) => o.value === value) ?? null;

  function findNextEnabled(start: number, step: 1 | -1): number {
    if (!options.length) return -1;
    let idx = start;
    for (let count = 0; count < options.length; count++) {
      idx = (idx + step + options.length) % options.length;
      if (!options[idx].disabled) return idx;
    }
    return -1;
  }

  function openMenu() {
    if (disabled || !options.length) return;
    const currentIdx = options.findIndex((o) => o.value === value && !o.disabled);
    setActiveIdx(currentIdx >= 0 ? currentIdx : findNextEnabled(-1, 1));
    setOpen(true);
  }

  function closeMenu(restoreFocus = false) {
    setOpen(false);
    if (restoreFocus) {
      requestAnimationFrame(() => btnRef.current?.focus({ preventScroll: true }));
    }
  }

  function commit(opt: SelectOption) {
    if (opt.disabled) return;
    onChange(opt.value);
    closeMenu(true);
  }

  useLayoutEffect(() => {
    if (!open || !wrapRef.current) return;
    const r = wrapRef.current.getBoundingClientRect();
    const minMenuWidth = Math.max(r.width, 196);
    setFlipRight(align === "right" || r.left + minMenuWidth > window.innerWidth - 12);
  }, [open, align]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onFocusIn = (e: FocusEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        closeMenu(true);
      }
    };
    window.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("focusin", onFocusIn);
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("focusin", onFocusIn);
      window.removeEventListener("keydown", onKey, true);
    };
  }, [open]);

  useEffect(() => {
    if (!open || activeIdx < 0 || !listRef.current) return;
    const el = listRef.current.children[activeIdx] as HTMLElement | undefined;
    el?.scrollIntoView({ block: "nearest" });
  }, [open, activeIdx]);

  function onTriggerKeyDown(e: KeyboardEvent<HTMLButtonElement>) {
    if (disabled) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!open) {
        openMenu();
      } else {
        setActiveIdx((i) => findNextEnabled(i < 0 ? 0 : i, e.key === "ArrowDown" ? 1 : -1));
      }
    } else if (e.key === "Home" && open) {
      e.preventDefault();
      setActiveIdx(findNextEnabled(-1, 1));
    } else if (e.key === "End" && open) {
      e.preventDefault();
      setActiveIdx(findNextEnabled(0, -1));
    } else if (e.key === "Enter" || e.key === " ") {
      if (open && activeIdx >= 0 && options[activeIdx]) {
        e.preventDefault();
        commit(options[activeIdx]);
      } else if (!open && e.key === " ") {
        e.preventDefault();
        openMenu();
      }
    } else if (e.key === "Escape" && open) {
      e.preventDefault();
      e.stopPropagation();
      closeMenu(true);
    }
  }

  return (
    <div
      ref={wrapRef}
      className={"tSelectWrap" + (className ? " " + className : "")}
      data-open={open ? "true" : "false"}
      data-disabled={disabled ? "true" : "false"}
    >
      <button
        id={id}
        ref={btnRef}
        type="button"
        className="tSelectBtn"
        disabled={disabled}
        aria-label={label}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-activedescendant={open && activeIdx >= 0 ? `${listId}-opt-${activeIdx}` : undefined}
        data-value={value}
        onClick={() => (open ? closeMenu(false) : openMenu())}
        onKeyDown={onTriggerKeyDown}
      >
        {(selected?.icon || icon) && <span className="tSelectIcon" aria-hidden="true">{selected?.icon || icon}</span>}
        <span className="tSelectText">{selected?.label ?? placeholder ?? t("select.placeholder", "Choose…")}</span>
        <ChevronDown size={15} className="tSelectCaret" aria-hidden="true" />
      </button>
      <AnimatePresence>
        {open && (
          <motion.ul
            ref={listRef}
            id={listId}
            role="listbox"
            aria-label={label}
            className={"tSelectMenu" + (flipRight ? " right" : "")}
            initial={{ opacity: 0, y: -6, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4, scale: 0.98 }}
            transition={{ duration: 0.16, ease: "easeOut" }}
          >
            {options.map((opt, i) => {
              const isSelected = opt.value === value;
              const isFocused = i === activeIdx;
              return (
                <li
                  key={opt.value + ":" + i}
                  id={`${listId}-opt-${i}`}
                  role="option"
                  aria-selected={isSelected}
                  aria-disabled={opt.disabled || undefined}
                  data-value={opt.value}
                  className={
                    "tSelectOpt" +
                    (isSelected ? " selected" : "") +
                    (isFocused ? " active" : "") +
                    (opt.disabled ? " disabled" : "")
                  }
                  onMouseEnter={() => {
                    if (!opt.disabled) setActiveIdx(i);
                  }}
                  onClick={() => commit(opt)}
                >
                  {opt.icon && <span className="tSelectOptIcon" aria-hidden="true">{opt.icon}</span>}
                  <span className="tSelectOptBody">
                    <span className="tSelectOptLabel">{opt.label}</span>
                    {opt.description && <small className="tSelectOptDesc">{opt.description}</small>}
                  </span>
                  {isSelected && <Check size={15} className="tSelectCheck" aria-hidden="true" />}
                </li>
              );
            })}
          </motion.ul>
        )}
      </AnimatePresence>
    </div>
  );
}
