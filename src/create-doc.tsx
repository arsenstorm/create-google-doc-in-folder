import {
  Action,
  ActionPanel,
  Form,
  Icon,
  List,
  open,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { withAccessToken } from "@raycast/utils";
import { useEffect, useState } from "react";
import { google } from "./lib/google-auth";
import { createDocument } from "./lib/google-docs";
import {
  listFolders,
  listFoldersInParent,
  listSharedDrives,
} from "./lib/google-drive";
import {
  addRecentFolder,
  getRecentFolders,
  type RecentFolder,
} from "./lib/recent-folders";
import type { GoogleFolder, SharedDrive } from "./types";

// Step 2: Document naming form
function CreateDocForm({ folder }: { folder: GoogleFolder }) {
  const [isCreating, setIsCreating] = useState(false);

  async function handleSubmit(values: { documentName: string }) {
    const documentName = values.documentName.trim() || "Untitled Document";

    setIsCreating(true);
    try {
      await showToast({
        style: Toast.Style.Animated,
        title: "Creating document...",
      });

      // Save folder as recently used
      await addRecentFolder(folder);

      const doc = await createDocument(documentName, folder.id);

      await showToast({
        style: Toast.Style.Success,
        title: "Document created!",
        message: doc.name,
      });

      await open(doc.webViewLink);
    } catch (error) {
      console.error("Failed to create document:", error);
      await showToast({
        style: Toast.Style.Failure,
        title: "Failed to create document",
        message: error instanceof Error ? error.message : "Unknown error",
      });
    } finally {
      setIsCreating(false);
    }
  }

  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm
            icon={Icon.Document}
            onSubmit={handleSubmit}
            title="Create Document"
          />
        </ActionPanel>
      }
      isLoading={isCreating}
    >
      <Form.Description text={folder.name} title="Folder" />
      <Form.TextField
        autoFocus
        id="documentName"
        placeholder="Untitled Document"
        title="Document Name"
      />
    </Form>
  );
}

// Folder browser for navigating through Drive hierarchy
function FolderBrowser({
  parentId = "root",
  parentName = "My Drive",
  driveId,
}: {
  parentId?: string;
  parentName?: string;
  driveId?: string;
}) {
  const { push } = useNavigation();
  const [allFolders, setAllFolders] = useState<GoogleFolder[]>([]);
  const [filteredFolders, setFilteredFolders] = useState<GoogleFolder[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [nextPageToken, setNextPageToken] = useState<string | undefined>();
  const [searchText, setSearchText] = useState("");
  const [isSearching, setIsSearching] = useState(false);

  useEffect(() => {
    loadFolders();
  }, [parentId, driveId]);

  async function loadFolders() {
    setIsLoading(true);
    try {
      const result = await listFoldersInParent(parentId, driveId);
      setAllFolders(result.items);
      setNextPageToken(result.nextPageToken);
    } catch (error) {
      console.error("Failed to load folders:", error);
      await showToast({
        style: Toast.Style.Failure,
        title: "Failed to load folders",
        message: error instanceof Error ? error.message : "Unknown error",
      });
    } finally {
      setIsLoading(false);
    }
  }

  async function loadMoreFolders() {
    if (!nextPageToken || searchText) {
      return;
    }
    try {
      const result = await listFoldersInParent(
        parentId,
        driveId,
        nextPageToken
      );
      setAllFolders((prev) => {
        const existingIds = new Set(prev.map((f) => f.id));
        const newFolders = result.items.filter((f) => !existingIds.has(f.id));
        return [...prev, ...newFolders];
      });
      setNextPageToken(result.nextPageToken);
    } catch (error) {
      console.error("Failed to load more folders:", error);
      await showToast({
        style: Toast.Style.Failure,
        title: "Failed to load more folders",
        message: error instanceof Error ? error.message : "Unknown error",
      });
    }
  }

  async function handleSearchTextChange(text: string) {
    setSearchText(text);
    if (!text.trim()) {
      setFilteredFolders([]);
      setIsSearching(false);
      return;
    }

    setIsSearching(true);
    setIsLoading(true);
    try {
      // Search via API for folders matching the filter within this parent
      const result = await listFoldersInParent(
        parentId,
        driveId,
        undefined,
        text
      );
      // Combine with local matches (deduplicated)
      const localMatches = allFolders.filter((f) =>
        f.name.toLowerCase().includes(text.toLowerCase())
      );
      const apiIds = new Set(result.items.map((f) => f.id));
      const uniqueLocalMatches = localMatches.filter((f) => !apiIds.has(f.id));
      setFilteredFolders([...result.items, ...uniqueLocalMatches]);
    } catch (error) {
      console.error("Failed to search folders:", error);
      // Fall back to local filtering on error
      const localMatches = allFolders.filter((f) =>
        f.name.toLowerCase().includes(text.toLowerCase())
      );
      setFilteredFolders(localMatches);
    } finally {
      setIsLoading(false);
    }
  }

  function handleOpenFolder(folder: GoogleFolder) {
    push(
      <FolderBrowser
        driveId={driveId}
        parentId={folder.id}
        parentName={folder.name}
      />
    );
  }

  function handleSelectFolder(folder: GoogleFolder) {
    push(<CreateDocForm folder={folder} />);
  }

  function handleSelectCurrentFolder() {
    push(
      <CreateDocForm
        folder={{
          id: parentId,
          name: parentName,
          mimeType: "application/vnd.google-apps.folder",
        }}
      />
    );
  }

  // For shared drives, the root IS the drive itself
  const isAtDriveRoot = Boolean(driveId && parentId === driveId);
  const folders = isSearching ? filteredFolders : allFolders;

  return (
    <List
      filtering={false}
      isLoading={isLoading}
      navigationTitle={parentName}
      onSearchTextChange={handleSearchTextChange}
      pagination={
        isSearching
          ? undefined
          : {
              hasMore: !!nextPageToken,
              onLoadMore: loadMoreFolders,
              pageSize: 100,
            }
      }
      searchBarPlaceholder="Search folders..."
      throttle
    >
      {parentId !== "root" && !isAtDriveRoot && (
        <List.Item
          actions={
            <ActionPanel>
              <Action
                icon={Icon.Document}
                onAction={handleSelectCurrentFolder}
                title="Create Doc Here"
              />
            </ActionPanel>
          }
          icon={Icon.Plus}
          key="create-doc-here"
          subtitle="Create document in this folder"
          title={`Create Doc in "${parentName}"`}
        />
      )}
      {isAtDriveRoot ? (
        <List.Item
          actions={
            <ActionPanel>
              <Action
                icon={Icon.Document}
                onAction={handleSelectCurrentFolder}
                title="Create Doc Here"
              />
            </ActionPanel>
          }
          icon={Icon.Plus}
          key="create-doc-drive-root"
          subtitle="Create document in drive root"
          title={`Create Doc in "${parentName}"`}
        />
      ) : null}
      {folders.length === 0 && !isLoading ? (
        <List.EmptyView
          description={
            parentId === "root" || isAtDriveRoot
              ? "This drive has no folders"
              : "This folder has no subfolders"
          }
          icon={Icon.Folder}
          title="No folders"
        />
      ) : (
        <List.Section title="Folders">
          {folders.map((folder) => (
            <List.Item
              actions={
                <ActionPanel>
                  <Action
                    icon={Icon.ArrowRight}
                    onAction={() => handleOpenFolder(folder)}
                    title="Open Folder"
                  />
                  <Action
                    icon={Icon.Document}
                    onAction={() => handleSelectFolder(folder)}
                    shortcut={{ modifiers: ["cmd"], key: "return" }}
                    title="Create Doc Here"
                  />
                </ActionPanel>
              }
              icon={Icon.Folder}
              key={folder.id}
              title={folder.name}
            />
          ))}
        </List.Section>
      )}
    </List>
  );
}

// Shared drives picker
function SharedDrivePicker() {
  const { push } = useNavigation();
  const [allDrives, setAllDrives] = useState<SharedDrive[]>([]);
  const [filteredDrives, setFilteredDrives] = useState<SharedDrive[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [nextPageToken, setNextPageToken] = useState<string | undefined>();
  const [searchText, setSearchText] = useState("");
  const [isSearching, setIsSearching] = useState(false);

  useEffect(() => {
    loadDrives();
  }, []);

  async function loadDrives() {
    setIsLoading(true);
    try {
      const result = await listSharedDrives();
      setAllDrives(result.items);
      setNextPageToken(result.nextPageToken);
    } catch (error) {
      console.error("Failed to load shared drives:", error);
      await showToast({
        style: Toast.Style.Failure,
        title: "Failed to load shared drives",
        message: error instanceof Error ? error.message : "Unknown error",
      });
    } finally {
      setIsLoading(false);
    }
  }

  async function loadMoreDrives() {
    if (!nextPageToken || searchText) {
      return;
    }
    try {
      const result = await listSharedDrives(nextPageToken);
      setAllDrives((prev) => {
        const existingIds = new Set(prev.map((d) => d.id));
        const newDrives = result.items.filter((d) => !existingIds.has(d.id));
        return [...prev, ...newDrives];
      });
      setNextPageToken(result.nextPageToken);
    } catch (error) {
      console.error("Failed to load more shared drives:", error);
      await showToast({
        style: Toast.Style.Failure,
        title: "Failed to load more shared drives",
        message: error instanceof Error ? error.message : "Unknown error",
      });
    }
  }

  async function handleSearchTextChange(text: string) {
    setSearchText(text);
    if (!text.trim()) {
      setFilteredDrives([]);
      setIsSearching(false);
      return;
    }

    setIsSearching(true);
    setIsLoading(true);
    try {
      // Search via API for drives matching the filter
      const result = await listSharedDrives(undefined, text);
      // Combine with local matches (deduplicated)
      const localMatches = allDrives.filter((d) =>
        d.name.toLowerCase().includes(text.toLowerCase())
      );
      const apiIds = new Set(result.items.map((d) => d.id));
      const uniqueLocalMatches = localMatches.filter((d) => !apiIds.has(d.id));
      setFilteredDrives([...result.items, ...uniqueLocalMatches]);
    } catch (error) {
      console.error("Failed to search shared drives:", error);
      // Fall back to local filtering on error
      const localMatches = allDrives.filter((d) =>
        d.name.toLowerCase().includes(text.toLowerCase())
      );
      setFilteredDrives(localMatches);
    } finally {
      setIsLoading(false);
    }
  }

  function handleSelectDrive(drive: SharedDrive) {
    push(
      <FolderBrowser
        driveId={drive.id}
        parentId={drive.id}
        parentName={drive.name}
      />
    );
  }

  const drives = isSearching ? filteredDrives : allDrives;

  return (
    <List
      filtering={false}
      isLoading={isLoading}
      navigationTitle="Shared Drives"
      onSearchTextChange={handleSearchTextChange}
      pagination={
        isSearching
          ? undefined
          : {
              hasMore: !!nextPageToken,
              onLoadMore: loadMoreDrives,
              pageSize: 100,
            }
      }
      searchBarPlaceholder="Search shared drives..."
      throttle
    >
      {drives.length === 0 && !isLoading ? (
        <List.EmptyView
          description="You don't have access to any shared drives"
          icon={Icon.TwoPeople}
          title="No shared drives"
        />
      ) : (
        <List.Section title="Shared Drives">
          {drives.map((drive) => (
            <List.Item
              actions={
                <ActionPanel>
                  <Action
                    icon={Icon.ArrowRight}
                    onAction={() => handleSelectDrive(drive)}
                    title="Browse Drive"
                  />
                </ActionPanel>
              }
              icon={Icon.TwoPeople}
              key={drive.id}
              title={drive.name}
            />
          ))}
        </List.Section>
      )}
    </List>
  );
}

// Step 1: Folder selection
function FolderSelector() {
  const { push } = useNavigation();
  const [recentFolders, setRecentFolders] = useState<RecentFolder[]>([]);
  const [searchResults, setSearchResults] = useState<GoogleFolder[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchText, setSearchText] = useState("");
  const [isSearching, setIsSearching] = useState(false);

  useEffect(() => {
    loadRecentFolders();
  }, []);

  async function loadRecentFolders() {
    try {
      const recent = await getRecentFolders();
      setRecentFolders(recent);
    } catch (error) {
      console.error("Failed to load recent folders:", error);
    } finally {
      setIsLoading(false);
    }
  }

  async function handleSearch(query: string) {
    if (!query.trim()) {
      setSearchResults([]);
      setIsSearching(false);
      return;
    }

    setIsSearching(true);
    setIsLoading(true);
    try {
      const results = await listFolders(query);
      setSearchResults(results);
    } catch (error) {
      console.error("Failed to search folders:", error);
      await showToast({
        style: Toast.Style.Failure,
        title: "Failed to search folders",
        message: error instanceof Error ? error.message : "Unknown error",
      });
    } finally {
      setIsLoading(false);
    }
  }

  function handleSearchTextChange(text: string) {
    setSearchText(text);
    if (!text.trim()) {
      setSearchResults([]);
      setIsSearching(false);
    }
  }

  function handleSelectFolder(folder: GoogleFolder) {
    push(<CreateDocForm folder={folder} />);
  }

  function handleBrowseDrive() {
    push(<FolderBrowser />);
  }

  function handleBrowseSharedDrives() {
    push(<SharedDrivePicker />);
  }

  // Convert recent folders to GoogleFolder type for consistent handling
  const recentAsGoogleFolders: GoogleFolder[] = recentFolders.map((f) => ({
    id: f.id,
    name: f.name,
    mimeType: "application/vnd.google-apps.folder",
  }));

  const foldersToShow = isSearching ? searchResults : recentAsGoogleFolders;
  const sectionTitle = isSearching ? "Search Results" : "Recent Folders";

  return (
    <List
      actions={
        <ActionPanel>
          <Action
            icon={Icon.MagnifyingGlass}
            onAction={() => handleSearch(searchText)}
            title="Search"
          />
        </ActionPanel>
      }
      isLoading={isLoading}
      onSearchTextChange={handleSearchTextChange}
      searchBarPlaceholder="Search Google Drive folders..."
      throttle
    >
      {!isSearching && (
        <List.Section title="Browse">
          <List.Item
            actions={
              <ActionPanel>
                <Action
                  icon={Icon.ArrowRight}
                  onAction={handleBrowseDrive}
                  title="Browse My Drive"
                />
              </ActionPanel>
            }
            icon={Icon.HardDrive}
            subtitle="Navigate through your folders"
            title="Browse My Drive"
          />
          <List.Item
            actions={
              <ActionPanel>
                <Action
                  icon={Icon.ArrowRight}
                  onAction={handleBrowseSharedDrives}
                  title="Browse Shared Drives"
                />
              </ActionPanel>
            }
            icon={Icon.TwoPeople}
            subtitle="Navigate through shared drives"
            title="Browse Shared Drives"
          />
        </List.Section>
      )}
      {foldersToShow.length === 0 && !isLoading && isSearching ? (
        <List.EmptyView
          description="Try a different search term"
          icon={Icon.Folder}
          title="No folders found"
        />
      ) : (
        foldersToShow.length > 0 && (
          <List.Section title={sectionTitle}>
            {foldersToShow.map((folder) => (
              <List.Item
                actions={
                  <ActionPanel>
                    <Action
                      icon={Icon.Check}
                      onAction={() => handleSelectFolder(folder)}
                      title="Select Folder"
                    />
                    <Action
                      icon={Icon.MagnifyingGlass}
                      onAction={() => handleSearch(searchText)}
                      shortcut={{ modifiers: ["cmd"], key: "s" }}
                      title="Search"
                    />
                  </ActionPanel>
                }
                icon={Icon.Folder}
                key={folder.id}
                title={folder.name}
              />
            ))}
          </List.Section>
        )
      )}
    </List>
  );
}

export default withAccessToken(google)(FolderSelector);
