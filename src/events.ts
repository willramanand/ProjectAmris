import type { CommandItem } from './components/command-palette/command-palette.js';
import type { RowKey, SortDirection } from './components/data-grid/data-grid.js';
import type { UploadFile } from './components/file-upload/file-upload.js';

export type AmToggleDetail = { open: boolean; value?: string };
export type AmSelectDetail = {
  command?: CommandItem;
  item?: HTMLElement;
  value?: string;
  label?: string;
};
export type AmSortDetail = { key: string; direction: SortDirection };
export type AmChangeDetail = {
  keys?: RowKey[];
  page?: number;
  panel?: string;
  value?: string;
};
export type AmSearchDetail = { query?: string; value?: string };
export type AmCompleteDetail = { value: string };
export type AmResizeDetail = { position: number };
export type AmFilesSelectedDetail = { files: File[]; items?: UploadFile[] };
export type AmFileRemoveDetail = { file: File; id: string };

export type AmOpenEvent = CustomEvent<void>;
export type AmCloseEvent = CustomEvent<void>;
export type AmClearEvent = CustomEvent<void>;
export type AmRemoveEvent = CustomEvent<void>;
export type AmToggleEvent = CustomEvent<AmToggleDetail>;
export type AmSelectEvent = CustomEvent<AmSelectDetail>;
export type AmSortEvent = CustomEvent<AmSortDetail>;
export type AmChangeEvent = CustomEvent<AmChangeDetail>;
export type AmSearchEvent = CustomEvent<AmSearchDetail>;
export type AmCompleteEvent = CustomEvent<AmCompleteDetail>;
export type AmResizeEvent = CustomEvent<AmResizeDetail>;
export type AmFilesSelectedEvent = CustomEvent<AmFilesSelectedDetail>;
export type AmFileRemoveEvent = CustomEvent<AmFileRemoveDetail>;

declare global {
  interface GlobalEventHandlersEventMap {
    'am-open': AmOpenEvent;
    'am-close': AmCloseEvent;
    'am-clear': AmClearEvent;
    'am-remove': AmRemoveEvent;
    'am-toggle': AmToggleEvent;
    'am-select': AmSelectEvent;
    'am-sort': AmSortEvent;
    'am-change': AmChangeEvent;
    'am-search': AmSearchEvent;
    'am-complete': AmCompleteEvent;
    'am-resize': AmResizeEvent;
    'am-files-selected': AmFilesSelectedEvent;
    'am-file-remove': AmFileRemoveEvent;
  }
}
