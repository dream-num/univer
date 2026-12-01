/**
 * Copyright 2023-present DreamNum Co., Ltd.
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

export type { IUniverRPCMainThreadConfig, IUniverRPCWorkerThreadConfig } from './config/config';
export { PLUGIN_CONFIG_KEY_MAIN_THREAD, PLUGIN_CONFIG_KEY_WORKER_THREAD } from './config/config';
export { DataSyncPrimaryController } from './controllers/data-sync/data-sync-primary.controller';
export { DataSyncReplicaController } from './controllers/data-sync/data-sync-replica.controller';
export { UniverRPCMainThreadPlugin } from './plugin';
export {
    IRemoteInstanceService,
    RemoteInstanceServiceName,
    RemoteSyncPrimaryService,
    RemoteSyncServiceName,
    WebWorkerRemoteInstanceService,
} from './services/remote-instance/remote-instance.service';
export { IRemoteSyncService } from './services/remote-instance/remote-instance.service';
export {
    DEFAULT_SNAPSHOT_CHUNK_OPTIONS,
    SnapshotChunkReceiver,
    SnapshotChunkSender,
} from './services/remote-instance/snapshot-chunk-coordinator';
export type {
    IAbortCreateInstanceParams,
    IBeginCreateInstanceParams,
    IChunkedRemoteEndpoint,
    ICommitCreateInstanceParams,
    ICreateInstanceParams,
    IPutInstanceChunkParams,
    ISnapshotChunkOptions,
} from './services/remote-instance/snapshot-chunk-coordinator';
export {
    SHEET_ROW_JSON_CODEC_ID,
    SheetRowJsonSnapshotCodec,
} from './services/remote-instance/snapshot-chunk.codec';
export type {
    ISnapshotChunkCodec,
    ISnapshotChunkLimits,
    ISnapshotChunkPayload,
} from './services/remote-instance/snapshot-chunk.codec';
export { ChannelService, IRPCChannelService } from './services/rpc/channel.service';
export { ChannelClient, ChannelServer, fromModule, toModule } from './services/rpc/rpc.service';
export type { IMessageProtocol } from './services/rpc/rpc.service';
