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

/* eslint-disable ts/no-explicit-any */

import { RxDisposable, UniverError, UniverErrorBase, UniverErrorCode } from '@univerjs/core';
import { BehaviorSubject, defer, firstValueFrom, isObservable, Observable, of, Subject } from 'rxjs';
import { filter, finalize, take, takeUntil, tap } from 'rxjs/operators';

// TODO: change this parameter type to `Serializable`.

/** This protocol is for transferring data from the two peer univer instance running in different locations. */
export interface IMessageProtocol {
    send(message: any): void;
    onMessage: Observable<any>;
}

// TODO: change this parameter type to `Serializable`.

/**
 * Channel is a combination of methods and event sources. These methods and
 * event sources are usually provided by the same service or controller.
 */
export interface IChannel {
    call<T>(method: string, args?: any): Promise<T>;
    subscribe<T>(event: string, args?: any): Observable<T>;
}

/**
 * Wrapper a service or a controller into a channel so it could be invoked by
 * a remote client. When the protocol is called, it would forward to the
 * underlying service or controller.
 *
 * @param module the wrapper service or controller
 * @returns the channel instance
 */
export function fromModule(module: unknown): IChannel {
    const handler = module as { [key: string]: unknown };

    // Iterate over the module and find all the methods and event sources.
    // const observables = new Map<string, Observable<any>>();

    return new (class implements IChannel {
        call<T>(method: string, args?: any): Promise<T> {
            const target = handler[method];
            if (typeof target === 'function') {
                let res = args ? target.apply(handler, args) : target.call(handler);
                if (!(res instanceof Promise)) {
                    res = Promise.resolve(res);
                }
                return res;
            }

            throw new UniverError(UniverErrorCode.RPC_FAILURE, `[RPC]: method not found for ${method}!`);
        }

        subscribe<T>(eventMethod: string, args?: any): Observable<T> {
            const target = handler[eventMethod];
            if (typeof target === 'function') {
                const res = args ? target.apply(handler, args) : target.call(handler);
                if (!isObservable(res)) {
                    return of(res);
                }
                return res as Observable<T>;
            }

            throw new UniverError(UniverErrorCode.RPC_FAILURE, `[RPC]: observable method not found for ${eventMethod}!`);
        }
    })();
}

/**
 * Wrap a channel into a service or a controller so it could be invoked by
 * the upper layer modules. When the service or controller is called, it would
 * request the remote server by calling the channel.
 *
 * @param channel
 * @returns A proxy object that forwards calls/subscriptions to the remote channel.
 */
export function toModule<T extends object>(channel: IChannel): T {
    return new Proxy({} as T, {
        get(_: T, propKey: string) {
            // a remote module is not disposable to the current instance
            if (propKey === 'dispose') {
                return undefined;
            }

            return function (...args: any[]) {
                const isObservable = propertyIsEventSource(propKey);
                if (isObservable) {
                    const observable = channel.subscribe(propKey, args);
                    return observable;
                }

                return channel.call(propKey, args);
            };
        },
    });
}

function propertyIsEventSource(name: string): boolean {
    return name.endsWith('$');
}

export interface IChannelClient {
    getChannel<T extends IChannel>(channelName: string): T;
}

export interface IChannelServer {
    registerChannel<T extends IChannel>(channelName: string, channel: T): void;
}

const CHANNEL_CLIENT_DISPOSED_ERROR_MESSAGE = '[ChannelClient]: client is disposed!';

export class ChannelClientDisposedError extends UniverErrorBase {
    constructor() {
        super(UniverErrorCode.DISPOSED, CHANNEL_CLIENT_DISPOSED_ERROR_MESSAGE);
        this.name = 'ChannelClientDisposedError';
    }
}

enum RequestType {
    /**
     * In Univer, we cannot make sure that when IPCServer constructs, the process (or thread)
     * where the corresponding IPCClient residents has bootstrapped and been ready to recieve messages.
     * This may result in the IPCClient hanging there, waiting for the `INITIALIZE` message that it has
     * already missed. So the client should send a REQUEST_INITIALIZATION in case of that.
     *
     * Later, we may want a more sophisticated RPC system where the server can serve more than
     * one clients, and this event may be removed.
     */
    REQUEST_INITIALIZATION = 50,

    /** A simple remote calling wrapper in a Promise. */
    CALL = 100,

    /** Subscribe to a remote Observable. */
    SUBSCRIBE = 101,

    /** Cancel subscription to that remove Observable. */
    UNSUBSCRIBE = 102,
}

interface IRPCRequest {
    seq: number;
    type: RequestType;
    channelName: string;
    method: string;
    args?: any[];
}

enum ResponseType {
    /**
     * When underlying protocol is established. The server should send the
     * client an `INITIALIZE` response to indicate that the server is up
     * and ready to provide services.
     */
    INITIALIZE = 0,

    CALL_SUCCESS = 201,
    CALL_FAILURE = 202,

    SUBSCRIBE_NEXT = 300,
    SUBSCRIBE_ERROR = 301,
    SUBSCRIBE_COMPLETE = 302,
}

interface IRPCResponse {
    /** It should be the same as its corresponding requests' `seq`. */
    seq: number;
    type: ResponseType;

    data?: any; // TODO: replace it with ISerializable.
}

interface IResponseHandler {
    handle(response: IRPCResponse): void;
    dispose(error: Error): void;
}

/**
 * This method provides implementation for `IChannel` and is responsible for
 * transforming a local calling to a RPC calling.
 */
export class ChannelClient extends RxDisposable implements IChannelClient {
    private _initialized = new BehaviorSubject<boolean>(false);
    private _lastRequestCounter = 0;
    private _pendingRequests = new Map<number, IResponseHandler>();

    constructor(private readonly _protocol: IMessageProtocol) {
        super();

        this._protocol.send({ type: RequestType.REQUEST_INITIALIZATION });
        this._protocol.onMessage.pipe(takeUntil(this.dispose$)).subscribe((message) => this._onMessage(message));
    }

    override dispose(): void {
        if (this._disposed) {
            return;
        }

        const error = new ChannelClientDisposedError();
        this._initialized.error(error);
        for (const responseHandler of this._pendingRequests.values()) {
            responseHandler.dispose(error);
        }
        this._pendingRequests.clear();
        super.dispose();
    }

    getChannel<T extends IChannel>(channelName: string): T {
        return {
            call: (method: string, args?: any) => {
                if (this._disposed) {
                    return Promise.reject(new ChannelClientDisposedError());
                }

                return this._remoteCall(channelName, method, args);
            },
            subscribe: (eventMethod: string, args?: any) => {
                if (this._disposed) {
                    throw new ChannelClientDisposedError();
                }

                return this._remoteSubscribe(channelName, eventMethod, args);
            },
        } as T;
    }

    private _whenReady(): Promise<boolean> {
        return firstValueFrom(
            this._initialized.pipe(
                filter((v) => v),
                take(1)
            )
        );
    }

    private _remoteCall(channelName: string, method: string, args?: any): Promise<any> {
        // Fast path: if the channel is already initialized, execute synchronously
        // to avoid yielding to the microtask queue. This prevents race conditions
        // where mutable args (e.g. snapshots) could be modified before serialization.
        if (this._initialized.getValue()) {
            return this._doRemoteCall(channelName, method, args);
        }

        return this._whenReady().then(() => this._doRemoteCall(channelName, method, args));
    }

    private _doRemoteCall(channelName: string, method: string, args?: any): Promise<any> {
        const sequence = ++this._lastRequestCounter;
        const type = RequestType.CALL;
        const request: IRPCRequest = { seq: sequence, type, channelName, method, args };
        const pendingRequests = this._pendingRequests;

        return new Promise((resolve, reject) => {
            const responseHandler: IResponseHandler = {
                handle(response: IRPCResponse) {
                    switch (response.type) {
                        case ResponseType.CALL_SUCCESS:
                            pendingRequests.delete(sequence);
                            resolve(response.data);
                            break;
                        case ResponseType.CALL_FAILURE:
                            pendingRequests.delete(sequence);
                            reject(response.data);
                            break;
                        default:
                            pendingRequests.delete(sequence);
                            reject(new UniverError(UniverErrorCode.RPC_FAILURE, '[ChannelClient]: unexpected call response.'));
                    }
                },
                dispose(error: Error) {
                    reject(error);
                },
            };

            this._pendingRequests.set(sequence, responseHandler);
            try {
                this._sendRequest(request);
            } catch (error) {
                pendingRequests.delete(sequence);
                reject(error);
            }
        });
    }

    private _remoteSubscribe(channelName: string, method: string, args?: any): Observable<any> {
        return new Observable((subscriber) => {
            const doSubscribe = () => {
                if (subscriber.closed) {
                    return;
                }

                const sequence = ++this._lastRequestCounter;
                const type = RequestType.SUBSCRIBE;
                const request: IRPCRequest = { seq: sequence, type, channelName, method, args };

                const responseHandler: IResponseHandler = {
                    handle(response: IRPCResponse) {
                        switch (response.type) {
                            case ResponseType.SUBSCRIBE_NEXT:
                                subscriber.next(response.data);
                                break;
                            case ResponseType.SUBSCRIBE_ERROR:
                                subscriber.error(response.data);
                                break;
                            case ResponseType.SUBSCRIBE_COMPLETE:
                                subscriber.complete();
                                break;
                            default:
                                subscriber.error(new UniverError(UniverErrorCode.RPC_FAILURE, '[ChannelClient]: unexpected subscription response.'));
                        }
                    },
                    dispose(error: Error) {
                        subscriber.error(error);
                    },
                };

                this._pendingRequests.set(sequence, responseHandler);
                subscriber.add(() => {
                    this._pendingRequests.delete(sequence);
                    this._sendRequest({ type: RequestType.UNSUBSCRIBE, seq: sequence, channelName, method });
                });
                this._sendRequest(request);
            };

            // Fast path: if the channel is already initialized, execute synchronously
            // to avoid yielding to the microtask queue.
            if (this._initialized.getValue()) {
                doSubscribe();
            } else {
                this._whenReady().then(doSubscribe).catch((error: unknown) => subscriber.error(error));
            }
        });
    }

    private _sendRequest(request: IRPCRequest): void {
        this._protocol.send(request);
    }

    private _onMessage(response: IRPCResponse): void {
        const { type: responseType, seq } = response;
        switch (responseType) {
            case ResponseType.INITIALIZE:
                this._initialized.next(true);
                break;
            case ResponseType.CALL_SUCCESS:
            case ResponseType.CALL_FAILURE:
            case ResponseType.SUBSCRIBE_NEXT:
            case ResponseType.SUBSCRIBE_COMPLETE:
            case ResponseType.SUBSCRIBE_ERROR: {
                const { _pendingRequests } = this;
                _pendingRequests.get(seq)?.handle(response);
                responseType !== ResponseType.SUBSCRIBE_NEXT && _pendingRequests.delete(seq);
                break;
            }
        }
    }
}

export class ChannelServer extends RxDisposable implements IChannelServer {
    private _channels = new Map<string, IChannel>();

    private _subscriptions = new Map<number, Subject<void>>();

    constructor(private readonly _protocol: IMessageProtocol) {
        super();

        this._protocol.onMessage.pipe(takeUntil(this.dispose$)).subscribe((message) => this._onRequest(message));
        this._sendInitialize();
    }

    override dispose(): void {
        super.dispose();

        for (const cancel$ of this._subscriptions.values()) {
            cancel$.next();
        }
        this._subscriptions.clear();
        this._channels.clear();
    }

    registerChannel(channelName: string, channel: IChannel): void {
        this._channels.set(channelName, channel);
    }

    private _onRequest(request: IRPCRequest): void {
        switch (request.type) {
            case RequestType.REQUEST_INITIALIZATION:
                this._sendInitialize();
                break;
            case RequestType.CALL:
                this._onMethodCall(request);
                break;
            case RequestType.SUBSCRIBE:
                this._onSubscribe(request);
                break;
            case RequestType.UNSUBSCRIBE:
                this._onUnsubscribe(request);
                break;
            default:
                break;
        }
    }

    private _sendInitialize(): void {
        this._sendResponse({ seq: -1, type: ResponseType.INITIALIZE });
    }

    private _onMethodCall(request: IRPCRequest): void {
        const { channelName, method, args } = request;
        const channel = this._channels.get(channelName);

        let promise: Promise<any>;
        try {
            if (!channel) {
                throw new UniverError(UniverErrorCode.RPC_FAILURE, `[ChannelServer]: Channel ${channelName} not found!`);
            }
            promise = args ? channel.call(method, args) : channel.call(method);
        } catch (err: unknown) {
            promise = Promise.reject(err instanceof Error ? err : new UniverError(UniverErrorCode.RPC_FAILURE, String(err)));
        }

        promise
            .then((data) => {
                this._sendResponse({ seq: request.seq, type: ResponseType.CALL_SUCCESS, data });
            })
            .catch((err) => {
                if (err instanceof Error) {
                    this._sendResponse({ seq: request.seq, type: ResponseType.CALL_FAILURE, data: err.message });
                } else {
                    this._sendResponse({ seq: request.seq, type: ResponseType.CALL_FAILURE, data: String(err) });
                }
            });
    }

    private _onSubscribe(request: IRPCRequest): void {
        const { channelName, seq, method, args } = request;
        if (this._subscriptions.has(seq)) {
            return;
        }

        const cancel$ = new Subject<void>();
        this._subscriptions.set(seq, cancel$);

        defer(() => {
            const channel = this._channels.get(channelName);
            if (!channel) {
                throw new UniverError(UniverErrorCode.RPC_FAILURE, `[ChannelServer]: Channel ${channelName} not found!`);
            }

            return channel.subscribe(method, args);
        }).pipe(
            // Report completion from the source only, since cancellation also completes the pipeline.
            tap({
                complete: () => {
                    this._sendResponse({ seq, type: ResponseType.SUBSCRIBE_COMPLETE });
                },
            }),
            takeUntil(cancel$),
            finalize(() => this._subscriptions.delete(seq))
        ).subscribe({
            next: (data) => {
                this._sendResponse({ seq, type: ResponseType.SUBSCRIBE_NEXT, data });
            },
            error: (error: unknown) => {
                const data = error instanceof Error ? error.message : String(error);
                this._sendResponse({ seq, type: ResponseType.SUBSCRIBE_ERROR, data });
            },
        });
    }

    private _onUnsubscribe(request: IRPCRequest): void {
        this._subscriptions.get(request.seq)?.next();
    }

    private _sendResponse(response: IRPCResponse): void {
        this._protocol.send(response);
    }
}
