import {
  BatchWriteCommand,
  DeleteCommand,
  QueryCommandInput,
  UpdateCommand,
  paginateQuery,
  QueryCommand,
  paginateScan,
} from "@aws-sdk/lib-dynamodb";
import { collectPageItems, createClient } from "./dynamo/dynamodb-lib";
import s3 from "../libs/s3-lib";
import { UploadStatus, UploadType } from "@datasets/shared";

const uploadTableName = process.env.UploadsTable!;
const client = createClient();

export const deleteUpload = async (
  decodedFileId: string,
  state: string,
  document: Record<string, any>
) => {
  var params = {
    Bucket: process.env.uploadsBucketName,
    Key: `${state}/${document.fileId}`,
  };
  await s3.deleteObject(params);

  await client.send(
    new DeleteCommand({
      TableName: uploadTableName,
      Key: {
        state,
        fileId: decodedFileId,
      },
    })
  );
};

// Notably does NOT allow update of upload status
export const updateUpload = async (
  state: string,
  username: string,
  filename: string,
  fileId: string,
  datasetId: string,
  filesize: number
) => {
  const params = {
    TableName: uploadTableName,
    Key: {
      state,
      fileId,
    },
    UpdateExpression:
      "SET uploadedUsername = :uploadedUsername, uploadedDate = :uploadedDate, filename = :filename, filesize = :filesize, datasetId = :datasetId",
    ExpressionAttributeValues: {
      ":uploadedUsername": username,
      ":uploadedDate": new Date().toISOString(),
      ":filename": filename,
      ":filesize": filesize,
      ":datasetId": datasetId,
    },
  };

  await client.send(new UpdateCommand(params));
};

export const createUpload = async (
  state: string,
  username: string,
  filename: string,
  fileId: string,
  datasetId: string,
  filesize: number
) => {
  const params = {
    TableName: uploadTableName,
    Key: {
      state,
      fileId,
    },
    UpdateExpression:
      "SET uploadedUsername = :uploadedUsername, uploadedDate = :uploadedDate, filename = :filename, filesize = :filesize, datasetId = :datasetId, uploadStatus = :uploadStatus",
    ExpressionAttributeValues: {
      ":uploadedUsername": username,
      ":uploadedDate": new Date().toISOString(),
      ":filename": filename,
      ":filesize": filesize,
      ":datasetId": datasetId,
      ":uploadStatus": UploadStatus.PENDING,
    },
  };

  await client.send(new UpdateCommand(params));
};

export const updateUploadStatus = async (
  state: string,
  fileId: string,
  uploadStatus: string
) => {
  const params = {
    TableName: uploadTableName,
    Key: {
      state,
      fileId,
    },
    UpdateExpression: "SET uploadStatus = :uploadStatus",
    ExpressionAttributeValues: {
      ":uploadStatus": uploadStatus,
    },
  };

  await client.send(new UpdateCommand(params));
};

export const batchPutUploads = async (uploads: UploadType[]) => {
  const BATCH_SIZE = 25;
  for (let i = 0; i < uploads.length; i += BATCH_SIZE) {
    const batch = uploads.slice(i, i + BATCH_SIZE);
    await client.send(
      new BatchWriteCommand({
        RequestItems: {
          [uploadTableName]: batch.map((upload) => ({
            PutRequest: { Item: upload },
          })),
        },
      })
    );
  }
};

export const queryUpload = async (fileId: string, state: string) => {
  const documentParams: QueryCommandInput = {
    TableName: uploadTableName,
    KeyConditionExpression: "#state = :state AND #fileId = :fileId",
    FilterExpression: "uploadStatus <> :uploadStatus",
    ExpressionAttributeNames: {
      "#fileId": "fileId",
      "#state": "state",
    },
    ExpressionAttributeValues: {
      ":state": state,
      ":fileId": fileId,
      ":uploadStatus": UploadStatus.DELETED,
    },
  };

  return await client.send(new QueryCommand(documentParams));
};

export const queryViewUploads = async () => {
  //Since we soft delete uploads, we want to filter our any that has been "deleted"
  const pages = paginateScan(
    { client },
    {
      TableName: uploadTableName,
      FilterExpression: "uploadStatus <> :uploadStatus",
      ExpressionAttributeValues: { ":uploadStatus": UploadStatus.DELETED },
    }
  );
  const items: Record<string, any>[] = [];
  for await (const page of pages) {
    items.push(...(page.Items ?? []));
  }
  return items as UploadType[];
};

export const queryStateUpload = async (state: string) => {
  //Since we soft delete uploads, we want to filter our any that has been "deleted" for the state
  const params: QueryCommandInput = {
    TableName: uploadTableName,
    KeyConditionExpression: "#state = :state",
    FilterExpression: "uploadStatus <> :uploadStatus",
    ExpressionAttributeNames: {
      "#state": "state",
    },
    ExpressionAttributeValues: {
      ":state": state,
      ":uploadStatus": UploadStatus.DELETED,
    },
  };

  const response = paginateQuery({ client }, params);
  const uploads = await collectPageItems(response);

  return uploads as UploadType[];
};
