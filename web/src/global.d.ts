interface Window {
  readonly showDirectoryPicker?: (options?: {
    mode?: "read" | "readwrite";
  }) => Promise<import("./model.ts").DirNode>;
}
