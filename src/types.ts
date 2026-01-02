export type GoogleFolder = {
  id: string;
  name: string;
  mimeType: string;
};

export type GoogleDoc = {
  id: string;
  name: string;
  webViewLink: string;
};

export type DriveFilesResponse = {
  files: GoogleFolder[];
  nextPageToken?: string;
};

export type SharedDrive = {
  id: string;
  name: string;
};

export type DrivesListResponse = {
  drives: SharedDrive[];
  nextPageToken?: string;
};

export type PaginatedResult<T> = {
  items: T[];
  nextPageToken?: string;
};
