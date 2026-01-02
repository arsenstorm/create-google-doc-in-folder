import type {
  DriveFilesResponse,
  DrivesListResponse,
  GoogleFolder,
  PaginatedResult,
  SharedDrive,
} from "../types";
import { getAccessToken } from "./google-auth";

const DRIVE_API_BASE = "https://www.googleapis.com/drive/v3";

export async function listFolders(query?: string): Promise<GoogleFolder[]> {
  const accessToken = await getAccessToken();

  // Build the query to search for folders
  let q = "mimeType='application/vnd.google-apps.folder' and trashed=false";
  if (query) {
    q += ` and name contains '${query.replace(/'/g, "\\'")}'`;
  }

  const params = new URLSearchParams({
    q,
    fields: "files(id,name,mimeType),nextPageToken",
    pageSize: "50",
    orderBy: "modifiedTime desc",
  });

  const response = await fetch(`${DRIVE_API_BASE}/files?${params}`, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (!response.ok) {
    const error = await response.text();
    throw new Error(`Failed to list folders: ${error}`);
  }

  const data = (await response.json()) as DriveFilesResponse;
  return data.files ?? [];
}

export async function listSharedDrives(
  pageToken?: string,
  nameFilter?: string
): Promise<PaginatedResult<SharedDrive>> {
  const accessToken = await getAccessToken();

  const params = new URLSearchParams({
    fields: "drives(id,name),nextPageToken",
    pageSize: "100",
  });

  // Add page token if provided
  if (pageToken) {
    params.set("pageToken", pageToken);
  }

  // Add name filter if provided
  if (nameFilter) {
    params.set("q", `name contains '${nameFilter.replace(/'/g, "\\'")}'`);
  }

  const response = await fetch(`${DRIVE_API_BASE}/drives?${params}`, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (!response.ok) {
    const error = await response.text();
    throw new Error(`Failed to list shared drives: ${error}`);
  }

  const data = (await response.json()) as DrivesListResponse;
  return {
    items: data.drives ?? [],
    nextPageToken: data.nextPageToken,
  };
}

export async function listFoldersInParent(
  parentId = "root",
  driveId?: string,
  pageToken?: string,
  nameFilter?: string
): Promise<PaginatedResult<GoogleFolder>> {
  const accessToken = await getAccessToken();

  let q = `mimeType='application/vnd.google-apps.folder' and trashed=false and '${parentId}' in parents`;

  // Add name filter if provided
  if (nameFilter) {
    q += ` and name contains '${nameFilter.replace(/'/g, "\\'")}'`;
  }

  const params = new URLSearchParams({
    q,
    fields: "files(id,name,mimeType),nextPageToken",
    pageSize: "100",
    orderBy: "name",
  });

  // Add shared drive parameters if driveId is provided
  if (driveId) {
    params.set("driveId", driveId);
    params.set("corpora", "drive");
    params.set("includeItemsFromAllDrives", "true");
    params.set("supportsAllDrives", "true");
  }

  // Add page token if provided
  if (pageToken) {
    params.set("pageToken", pageToken);
  }

  const response = await fetch(`${DRIVE_API_BASE}/files?${params}`, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (!response.ok) {
    const error = await response.text();
    throw new Error(`Failed to list folders in parent: ${error}`);
  }

  const data = (await response.json()) as DriveFilesResponse;
  return {
    items: data.files ?? [],
    nextPageToken: data.nextPageToken,
  };
}

export async function getFolderDetails(
  folderId: string
): Promise<GoogleFolder | null> {
  const accessToken = await getAccessToken();

  const params = new URLSearchParams({
    fields: "id,name,mimeType",
  });

  const response = await fetch(
    `${DRIVE_API_BASE}/files/${folderId}?${params}`,
    {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    }
  );

  if (!response.ok) {
    if (response.status === 404) {
      return null;
    }
    const error = await response.text();
    throw new Error(`Failed to get folder details: ${error}`);
  }

  return (await response.json()) as GoogleFolder;
}

export async function getFoldersByIds(
  folderIds: string[]
): Promise<GoogleFolder[]> {
  const folders: GoogleFolder[] = [];

  for (const id of folderIds) {
    const folder = await getFolderDetails(id);
    if (folder) {
      folders.push(folder);
    }
  }

  return folders;
}
