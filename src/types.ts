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
