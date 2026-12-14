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

import type { IUser, UniverInstanceType } from '@univerjs/core';
import type { IAddCommentCommandParams, IThreadComment, IUpdateCommentCommandParams } from '@univerjs/thread-comment';
import type { IUniverUIConfig } from '@univerjs/ui';
import {
    dateKit,
    generateRandomId,
    getIntlLocaleTag,
    ICommandService,
    isSafeUrl,
    LocaleService,
    RegionService,
    UserManagerService,
} from '@univerjs/core';
import { borderClassName, Button, clsx, Dropdown, scrollbarClassName, Tooltip } from '@univerjs/design';
import { CloseIcon, DeleteIcon, MoreHorizontalIcon, ReplyToCommentIcon, SuccessIcon, SuccessOutlineIcon } from '@univerjs/icons';
import {
    AddCommentCommand,
    DeleteCommentCommand,
    DeleteCommentTreeCommand,
    getDT,
    IThreadCommentAuthzService,
    ResolveCommentCommand,
    ThreadCommentModel,
    UpdateCommentCommand,
} from '@univerjs/thread-comment';
import { ComponentManager, UI_PLUGIN_CONFIG_KEY, useConfigValue, useDependency, useEvent, useObservable, UserInfo } from '@univerjs/ui';
import { useEffect, useMemo, useRef, useState } from 'react';
import { debounceTime, map, of, startWith } from 'rxjs';
import type { LocaleKey } from '../locale/types';
import type { IThreadCommentHeaderProps, IThreadCommentItemFooterProps, IThreadCommentItemMenuProps, IThreadCommentLinkProps, IThreadCommentReplyAttachmentProps } from './thread-comment-host';
import type { IThreadCommentEditorInstance, ThreadCommentEditor } from './ThreadCommentEditor';
import { SetActiveCommentOperation } from '../commands/operations/comment.operations';
import { transformDocument2TextNodes, transformTextNodes2Document } from './thread-comment-editor/util';
import { THREAD_COMMENT_HEADER_COMPONENT, THREAD_COMMENT_ITEM_FOOTER_COMPONENT, THREAD_COMMENT_ITEM_MENU_COMPONENT, THREAD_COMMENT_LINK_COMPONENT, THREAD_COMMENT_REPLY_ATTACHMENT_COMPONENT } from './thread-comment-host';
import { getThreadCommentEditorId } from './thread-comment-tree/util';
import { ThreadCommentEditorSlot } from './ThreadCommentEditor';
import { renderCommentLinks } from './ThreadCommentLink';

export enum ThreadCommentTreeLocation {
    CELL = 'CELL',
    PANEL = 'PANEL',
};

export interface IThreadCommentTreeProps {
    full?: boolean;
    id?: string;
    unitId: string;
    subUnitId: string;
    type: UniverInstanceType;
    refStr?: string;
    displayRef?: string;
    showEdit?: boolean;
    onPrevious?: () => void;
    onNext?: () => void;
    onClick?: () => void;
    showHighlight?: boolean;
    onClose?: () => void;
    getSubUnitName: (subUnitId: string) => string;
    location: ThreadCommentTreeLocation;
    autoFocus?: boolean;
    onMouseEnter?: () => void;
    onMouseLeave?: () => void;
    onAddComment?: (comment: IThreadComment) => boolean | void | Promise<boolean | void>;
    onDeleteComment?: (comment: IThreadComment) => boolean | Promise<boolean>;
    onAfterDeleteComment?: (comment: IThreadComment) => void | Promise<void>;
    onResolve?: (resolved: boolean) => void;
    style?: React.CSSProperties;
    DropdownComponent?: typeof Dropdown;
    EditorComponent?: typeof ThreadCommentEditor;
}

export interface IThreadCommentItemProps {
    item: IThreadComment;
    replyTarget?: IThreadComment;
    onLocate?: LocateReply;
    highlighted?: boolean;
    onReturn?: () => void;
    hideReply?: boolean;
    unitId: string;
    subUnitId: string;
    onEditingChange?: (editing: boolean) => void;
    editing?: boolean;
    onClick?: () => void;
    resolved?: boolean;
    onReply: (user: IUser | undefined) => void;
    isRoot?: boolean;
    onClose?: () => void;
    onDeleteComment?: (comment: IThreadComment) => boolean | Promise<boolean>;
    onAfterDeleteComment?: (comment: IThreadComment) => void | Promise<void>;
    type: UniverInstanceType;
    threadCommentEditorId: string;
    DropdownComponent: typeof Dropdown;
    EditorComponent: typeof ThreadCommentEditor;
}

type LocateReply = (id: string, origin: HTMLButtonElement) => void;

function useReplyNavigation(scroller: React.RefObject<HTMLDivElement | null>, editorId: string) {
    const [highlight, setHighlight] = useState<{ id: string; editorId: string }>();
    const [back, setBack] = useState<{ id: string; editorId: string; origin: HTMLButtonElement }>();

    if (back && back.editorId !== editorId) {
        setBack(undefined);
    }
    if (highlight && highlight.editorId !== editorId) {
        setHighlight(undefined);
    }

    useEffect(() => {
        if (!highlight) {
            return;
        }
        const timer = setTimeout(() => setHighlight(undefined), 1600);
        return () => clearTimeout(timer);
    }, [highlight]);

    useEffect(() => {
        if (back?.origin.matches(':focus-visible')) {
            scroller.current?.querySelector<HTMLButtonElement>('[data-reply-return]')?.focus({ preventScroll: true });
        }
    }, [back, scroller]);

    const locate: LocateReply = (id, origin) => {
        // A sheet can show the same discussion in its panel and cell popup at the same time.
        const row = Array.from(scroller.current?.children ?? []).find((element) => element.getAttribute('data-comment-id') === id);
        if (!row) {
            return;
        }

        const top = origin.getBoundingClientRect().top;
        row.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
        setHighlight({ id, editorId });
        const moved = Math.abs(origin.getBoundingClientRect().top - top) > 1;
        if (moved) {
            // Keep the author and the return action clear of sticky panel headers.
            row.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
        }
        setBack(moved ? { id, editorId, origin } : undefined);
    };

    function goBack() {
        setBack(undefined);
        setHighlight(undefined);
        if (back?.origin.isConnected) {
            back.origin.scrollIntoView({ block: 'center', inline: 'nearest' });
            back.origin.focus({ preventScroll: true });
        }
    }

    return { highlight, locate, back, goBack };
}

interface IReplyPreviewProps {
    onLocate?: LocateReply;
    id: string;
    target?: IThreadComment;
    onClear?: () => void;
}

function ReplyPreview({ id, target, onClear, onLocate }: IReplyPreviewProps) {
    const localeService = useDependency(LocaleService);
    const users = useDependency(UserManagerService);
    useObservable(users.userChange$);
    const user = target && users.getUser(target.personId);
    const components = useDependency(ComponentManager);
    const Link: React.ComponentType<IThreadCommentLinkProps> | undefined = components.get(THREAD_COMMENT_LINK_COMPONENT);
    const Attachment: React.ComponentType<IThreadCommentReplyAttachmentProps> | undefined = components.get(THREAD_COMMENT_REPLY_ATTACHMENT_COMPONENT);
    const text = target && transformDocument2TextNodes(target.text).map((paragraph, index) => [
        index ? ' ' : '',
        paragraph.map((node, key) => {
            if (node.type === 'mention') {
                return node.content.label;
            }
            const { unitId, subUnitId, threadId } = target;
            return Link ? renderCommentLinks(node, Link, { unitId, subUnitId, threadId, commentId: id }, key) : node.content;
        }),
    ]);

    return (
        <blockquote
            data-reply-to-comment-id={id}
            className="
              univer-relative univer-m-0 univer-mb-1 univer-flex univer-items-center univer-gap-1 univer-text-xs
            "
        >
            <ReplyToCommentIcon className="univer-shrink-0" />
            {target && onLocate && (
                <button
                    type="button"
                    data-reply-jump
                    aria-label={localeService.t<LocaleKey>('thread-comment-ui.item.showOriginal')}
                    className="
                      univer-absolute univer-inset-0 univer-z-[1] univer-cursor-pointer univer-border-0
                      univer-bg-transparent univer-p-0
                    "
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={(event) => {
                        event.stopPropagation();
                        onLocate(id, event.currentTarget);
                    }}
                />
            )}
            {Attachment && target?.attachments?.length
                ? (
                    <Attachment
                        unitId={target.unitId}
                        subUnitId={target.subUnitId}
                        threadId={target.threadId}
                        commentId={id}
                        attachments={target.attachments}
                    />
                )
                : null}
            <span className="univer-min-w-0 univer-flex-1 univer-truncate">
                {target
                    ? (
                        <>
                            <UserInfo
                                user={{ userId: target.personId, name: user?.name || target.authorName, avatar: user?.avatar }}
                                context={{
                                    scene: 'comment-author',
                                    unitId: target.unitId,
                                    subUnitId: target.subUnitId,
                                    commentId: id,
                                    threadId: target.threadId,
                                }}
                                part="name"
                            />
                            {target.text?.dataStream.trim() && (
                                <>
                                    <span data-reply-separator> · </span>
                                    <span data-reply-summary>{text}</span>
                                </>
                            )}
                        </>
                    )
                    : localeService.t<LocaleKey>('thread-comment-ui.item.deletedComment')}
            </span>
            {onClear && (
                <Button
                    type="button"
                    size="icon"
                    variant="text"
                    className="univer-relative univer-z-[2]"
                    aria-label={localeService.t<LocaleKey>('thread-comment-ui.editor.cancelReply')}
                    onClick={(event) => {
                        event.stopPropagation();
                        onClear();
                    }}
                >
                    <CloseIcon />
                </Button>
            )}
        </blockquote>
    );
}

const ThreadCommentItem = (props: IThreadCommentItemProps) => {
    const {
        item,
        replyTarget,
        unitId,
        subUnitId,
        editing,
        onEditingChange,
        onReply,
        resolved,
        isRoot,
        onClose,
        onDeleteComment,
        onAfterDeleteComment,
        type,
        threadCommentEditorId,
        DropdownComponent,
        EditorComponent,
    } = props;
    const commandService = useDependency(ICommandService);
    const localeService = useDependency(LocaleService);
    const regionService = useDependency(RegionService);
    const userManagerService = useDependency(UserManagerService);
    useObservable(userManagerService.userChange$);
    const user = userManagerService.getUser(item.personId);
    const userInfo = { userId: item.personId, name: user?.name || item.authorName, avatar: user?.avatar };
    const userContext = { scene: 'comment-author' as const, unitId, subUnitId, commentId: item.id, threadId: item.threadId };
    const authzService = useDependency(IThreadCommentAuthzService);
    const canEdit = authzService.canWrite('update', item);
    const canDelete = authzService.canWrite('delete', item);
    const canReply = authzService.canWrite('reply', item);
    const components = useDependency(ComponentManager);
    const [menuOpen, setMenuOpen] = useState(false);
    const [actionsContainer, setActionsContainer] = useState<HTMLSpanElement | null>(null);
    const Menu: React.ComponentType<IThreadCommentItemMenuProps> | undefined = components.get(THREAD_COMMENT_ITEM_MENU_COMPONENT);
    const Header = components.get(THREAD_COMMENT_HEADER_COMPONENT);
    const Footer: React.ComponentType<IThreadCommentItemFooterProps> | undefined = components.get(THREAD_COMMENT_ITEM_FOOTER_COMPONENT);
    const Link: React.ComponentType<IThreadCommentLinkProps> | undefined = components.get(THREAD_COMMENT_LINK_COMPONENT);
    const linkContext = { unitId, subUnitId, threadId: item.threadId, commentId: item.id };
    const uiConfig = useConfigValue<IUniverUIConfig>(UI_PLUGIN_CONFIG_KEY);
    const avatarFallback = uiConfig?.avatarFallback;
    const currentRegion = useObservable(regionService.currentRegion$, regionService.getCurrentRegion());
    const direction = useObservable(localeService.direction$, localeService.getDirection());
    function formatCommentDateTime(value: string, region: string): string {
        const date = dateKit(value);
        const regionTag = getIntlLocaleTag(region);

        return date.formatIntl(regionTag, {
            year: 'numeric',
            month: 'numeric',
            day: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
            hour12: false,
            numberingSystem: 'latn',
        });
    }

    const dateText = formatCommentDateTime(item.dT, currentRegion);

    const paragraphs = useMemo(() => transformDocument2TextNodes(item.text), [item.text]);
    const text = Menu || Footer ? paragraphs.map((line) => line.map((node) => node.type === 'mention' ? node.content.label : node.content).join('')).join('\n') : '';

    const handleDeleteItem = async () => {
        try {
            if (await onDeleteComment?.(item) === false) {
                if (isRoot) {
                    onClose?.();
                }
                return;
            }

            const success = await commandService.executeCommand(
                isRoot ? DeleteCommentTreeCommand.id : DeleteCommentCommand.id,
                {
                    unitId,
                    subUnitId,
                    commentId: item.id,
                }
            );
            if (success) {
                try {
                    await onAfterDeleteComment?.(item);
                } catch {
                    // The comment is already deleted; auxiliary anchor cleanup must not reopen it.
                }
                if (isRoot) {
                    onClose?.();
                }
            }
        } catch {
            // Keep the thread visible so the user can retry after the remote failure.
        }
    };

    const showEditAction = canEdit && !resolved;
    const showDeleteAction = canDelete && (!resolved || (Header && isRoot));
    const renderMenu = (extra?: React.ReactNode) => {
        if (!extra && !showEditAction && !showDeleteAction) {
            return null;
        }
        return (
            <DropdownComponent
                open={menuOpen}
                onOpenChange={setMenuOpen}
                overlay={(
                    <div dir={direction} className="univer-rounded-lg">
                        <ul
                            data-comment-menu
                            onClick={(event) => {
                                if (event.target instanceof Element && event.target.closest('button')) {
                                    setMenuOpen(false);
                                }
                                event.stopPropagation();
                            }}
                            className={`
                              univer-m-0 univer-box-border univer-grid univer-list-none univer-p-1.5 univer-text-sm
                              rtl:univer-text-right
                              [&_button]:univer-block [&_button]:univer-w-full [&_button]:univer-cursor-pointer
                              [&_button]:univer-rounded [&_button]:univer-border-0 [&_button]:univer-bg-transparent
                              [&_button]:univer-px-2 [&_button]:univer-py-1.5 [&_button]:univer-text-left
                              [&_button]:univer-text-inherit [&_button]:univer-transition-colors
                              rtl:[&_button]:univer-text-right
                            `}
                        >
                            {showEditAction
                                ? (
                                    <li>
                                        <button
                                            type="button"
                                            className={`
                                              hover:univer-bg-gray-100
                                              dark:hover:!univer-bg-gray-600
                                            `}
                                            onClick={() => onEditingChange?.(true)}
                                        >
                                            {localeService.t<LocaleKey>('thread-comment-ui.item.edit')}
                                        </button>
                                    </li>
                                )
                                : null}
                            {extra}
                            {showDeleteAction
                                ? (
                                    <li>
                                        <button
                                            type="button"
                                            className={`
                                              hover:univer-bg-gray-100
                                              dark:hover:!univer-bg-gray-600
                                            `}
                                            onClick={handleDeleteItem}
                                        >
                                            {localeService.t<LocaleKey>('thread-comment-ui.item.delete')}
                                        </button>
                                    </li>
                                )
                                : null}
                        </ul>
                    </div>
                )}
            >
                <button
                    type="button"
                    data-comment-more
                    aria-label={localeService.t<LocaleKey>('thread-comment-ui.item.more')}
                    className={`
                      univer-ml-1 univer-inline-flex univer-size-6 univer-cursor-pointer univer-items-center
                      univer-justify-center univer-rounded-sm univer-border-0 univer-bg-transparent univer-p-0
                      univer-text-base univer-text-inherit
                      hover:univer-bg-gray-50
                      rtl:univer-ml-0 rtl:univer-mr-1
                      dark:hover:!univer-bg-gray-800
                    `}
                >
                    <MoreHorizontalIcon />
                </button>
            </DropdownComponent>
        );
    };

    return (
        <div
            className="
              univer-group univer-relative univer-mb-3 univer-pl-[30px]
              data-[reply-highlight]:univer-rounded-lg data-[reply-highlight]:univer-bg-primary-50
              rtl:univer-pl-0 rtl:univer-pr-[30px]
              dark:data-[reply-highlight]:univer-bg-gray-700
            "
            data-comment-id={item.id}
            data-reply-highlight={props.highlighted || undefined}
        >
            <div
                className="
                  univer-absolute univer-left-0 univer-top-0
                  rtl:univer-left-auto rtl:univer-right-0
                "
                aria-hidden="true"
            >
                <UserInfo user={userInfo} context={userContext} part="avatar" fallbackSrc={avatarFallback} />
            </div>
            {item.personId || user || item.authorName || Header
                ? (
                    <div className="univer-mb-1 univer-flex univer-h-6 univer-items-center univer-justify-between">
                        <div className="univer-text-sm univer-font-medium univer-leading-5">
                            <UserInfo user={userInfo} context={userContext} part="name" />
                        </div>
                        <div data-comment-actions>
                            {Footer && <span ref={setActionsContainer} />}
                            {!resolved && !props.hideReply && canReply && (
                                <button
                                    type="button"
                                    aria-label={localeService.t<LocaleKey>('thread-comment-ui.item.reply')}
                                    className={`
                                      univer-ml-1 univer-inline-flex univer-size-6 univer-cursor-pointer
                                      univer-items-center univer-justify-center univer-rounded-sm univer-border-0
                                      univer-bg-transparent univer-p-0 univer-text-base univer-text-inherit
                                      univer-opacity-0
                                      group-hover:univer-opacity-100
                                      hover:univer-bg-gray-50
                                      focus:univer-opacity-100
                                      rtl:univer-ml-0 rtl:univer-mr-1
                                      dark:hover:!univer-bg-gray-800
                                      [@media(hover:none)]:univer-opacity-100
                                    `}
                                    onClick={() => onReply(user)}
                                >
                                    <ReplyToCommentIcon />
                                </button>
                            )}
                            {Menu ? <Menu {...linkContext} text={text} renderMenu={renderMenu} /> : renderMenu()}
                        </div>
                    </div>
                )
                : null}
            {dateText && (
                <time
                    className={`
                      univer-mb-1 univer-block univer-text-xs/normal univer-text-gray-600
                      rtl:univer-text-right
                      dark:!univer-text-gray-200
                    `}
                >
                    <bdo dir="ltr">{dateText}</bdo>
                </time>
            )}
            {item.replyToCommentId && (
                <ReplyPreview id={item.replyToCommentId} target={replyTarget} onLocate={props.onLocate} />
            )}
            {editing
                ? (
                    <EditorComponent
                        type={type}
                        id={item.id}
                        threadId={item.threadId}
                        comment={item}
                        onCancel={() => onEditingChange?.(false)}
                        autoFocus
                        unitId={unitId}
                        subUnitId={subUnitId}
                        editorId={threadCommentEditorId}
                        onSave={async ({ text, attachments }, isCurrentDraft) => {
                            const success = await commandService.executeCommand(
                                UpdateCommentCommand.id,
                                {
                                    unitId,
                                    subUnitId,
                                    payload: {
                                        commentId: item.id,
                                        text,
                                        ...(attachments !== undefined && attachments !== item.attachments && { attachments }),
                                    },
                                } as IUpdateCommentCommandParams
                            );
                            if (success && isCurrentDraft?.() !== false) {
                                onEditingChange?.(false);
                            }
                            return success;
                        }}
                    />
                )
                : (
                    <div
                        tabIndex={-1}
                        className={`
                          univer-select-text univer-text-sm univer-text-gray-900
                          dark:!univer-text-gray-0
                        `}
                    >
                        {paragraphs.map((paragraph, paragraphIndex) => {
                            let offset = 0;

                            return (
                                <div
                                    key={item.text.paragraphs?.[paragraphIndex]?.paragraphId ?? item.text.paragraphs?.[paragraphIndex]?.startIndex ?? item.id}
                                    className="univer-break-words"
                                >
                                    {paragraph.map((node) => {
                                        const key = offset;
                                        offset += node.type === 'mention' ? node.content.label.length : node.content.length;

                                        if (Link && node.type !== 'mention') {
                                            return renderCommentLinks(node, Link, linkContext, key);
                                        }
                                        switch (node.type) {
                                            case 'mention':
                                                return (
                                                    <span className="univer-text-primary-600" key={key}>
                                                        <UserInfo
                                                            part="name"
                                                            user={{ userId: node.content.id, name: node.content.label }}
                                                            context={{ ...userContext, scene: 'comment-mention' }}
                                                        />
                                                        {' '}
                                                    </span>
                                                );
                                            case 'hyperlink': {
                                                const url = node.range.properties?.url;
                                                if (!isSafeUrl(url)) {
                                                    return node.content;
                                                }
                                                return (
                                                    <a
                                                        key={key}
                                                        href={url}
                                                        target="_blank"
                                                        rel="noopener noreferrer"
                                                        className="univer-text-primary-600 univer-underline"
                                                        onClick={(event) => event.stopPropagation()}
                                                    >
                                                        {node.content}
                                                    </a>
                                                );
                                            }
                                            default:
                                                return node.content;
                                        }
                                    })}
                                </div>
                            );
                        })}
                    </div>
                )}
            {!editing && Footer && (
                <Footer
                    text={text}
                    actionsContainer={actionsContainer ?? undefined}
                    unitId={unitId}
                    subUnitId={subUnitId}
                    threadId={item.threadId}
                    commentId={item.id}
                    attachments={item.attachments ?? []}
                    canReply={!resolved && canReply}
                    resolved={Boolean(resolved)}
                />
            )}
            {props.onReturn && (
                <button
                    type="button"
                    data-reply-return
                    className="
                      univer-cursor-pointer univer-border-0 univer-bg-transparent univer-p-0 univer-text-xs
                      univer-text-primary-600
                    "
                    onClick={(event) => {
                        event.stopPropagation();
                        props.onReturn?.();
                    }}
                >
                    {localeService.t<LocaleKey>('thread-comment-ui.item.backToReply')}
                </button>
            )}
        </div>
    );
};

export const ThreadCommentTree = (props: IThreadCommentTreeProps) => {
    const {
        id,
        unitId,
        subUnitId,
        refStr,
        displayRef,
        showEdit = true,
        onClick,
        showHighlight,
        onClose,
        getSubUnitName,
        location,
        autoFocus,
        onMouseEnter,
        onMouseLeave,
        onAddComment,
        onDeleteComment,
        onAfterDeleteComment,
        onResolve,
        type,
        style,
        full,
        DropdownComponent = Dropdown,
        EditorComponent = ThreadCommentEditorSlot,
    } = props;
    const threadCommentModel = useDependency(ThreadCommentModel);
    const [isHover, setIsHover] = useState(false);
    const [editingId, setEditingId] = useState('');
    const [selectedReply, setSelectedReply] = useState<{ id: string; editorId: string; user?: IUser }>();
    const updte$ = useMemo(() => threadCommentModel.commentUpdate$.pipe(debounceTime(16)), [threadCommentModel]);
    const comments = useObservable(
        () => id
            ? updte$.pipe(
                map(() => threadCommentModel.getCommentWithChildren(unitId, subUnitId, id)),
                startWith(threadCommentModel.getCommentWithChildren(unitId, subUnitId, id))
            )
            : of(null),
        null,
        false,
        [id, subUnitId, threadCommentModel, unitId, updte$]
    );
    const commandService = useDependency(ICommandService);
    const localeService = useDependency(LocaleService);
    const userManagerService = useDependency(UserManagerService);
    const Header: React.ComponentType<IThreadCommentHeaderProps> | undefined = useDependency(ComponentManager).get(THREAD_COMMENT_HEADER_COMPONENT);
    const resolved = comments?.root.resolved;
    const currentUser = useObservable(userManagerService.currentUser$);
    const authzService = useDependency(IThreadCommentAuthzService);
    const canResolve = comments ? authzService.canWrite('resolve', comments.root) : false;
    const canDeleteRoot = comments ? authzService.canWrite('delete', comments.root) : false;
    const canComment = comments
        ? authzService.canWrite('reply', comments.root)
        : authzService.canWrite('add', { unitId, subUnitId, ref: refStr ?? '' });
    const editorRef = useRef<IThreadCommentEditorInstance>(null);
    const fallbackEditorId = useMemo(() => generateRandomId(6), []);
    const renderComments = useMemo(() => comments ? [comments.root, ...comments.children] : [], [comments]);
    const commentsById = useMemo(() => new Map(renderComments.map((comment) => [comment.id, comment])), [renderComments]);
    const composerRef = useRef<HTMLDivElement>(null);
    const scrollerRef = useRef<HTMLDivElement>(null);
    const handleMouseLeave = useEvent(onMouseLeave);
    const handleResolve: React.MouseEventHandler<HTMLButtonElement> = async (e) => {
        e.stopPropagation();
        try {
            const success = await commandService.executeCommand(ResolveCommentCommand.id, {
                unitId,
                subUnitId,
                commentId: id,
                resolved: !resolved,
            });
            if (!success) {
                return;
            }

            await commandService.executeCommand(SetActiveCommentOperation.id, resolved
                ? { unitId, subUnitId, commentId: id }
                : undefined);
            onResolve?.(!resolved);
        } catch {
            // Keep the current resolved state when the remote write fails.
        }
    };

    const handleDeleteRoot: React.MouseEventHandler<HTMLButtonElement> = async (e) => {
        e.stopPropagation();
        const root = comments?.root;
        if (!root) {
            return;
        }

        try {
            if (await onDeleteComment?.(root) === false) {
                await commandService.executeCommand(SetActiveCommentOperation.id);
                onClose?.();
                return;
            }

            const success = await commandService.executeCommand(
                DeleteCommentTreeCommand.id,
                {
                    unitId,
                    subUnitId,
                    commentId: id,
                }
            );
            if (success) {
                try {
                    await onAfterDeleteComment?.(root);
                } catch {
                    // The comment is already deleted; auxiliary anchor cleanup must not reopen it.
                }
                await commandService.executeCommand(SetActiveCommentOperation.id);
                onClose?.();
            }
        } catch {
            // Keep the thread visible so the user can retry after the remote failure.
        }
    };

    useEffect(() => {
        return handleMouseLeave;
    }, [handleMouseLeave]);

    const subUnitName = getSubUnitName(comments?.root.subUnitId ?? subUnitId);
    const editorVisible = showEdit && !editingId && !resolved && canComment;
    const threadCommentEditorId = getThreadCommentEditorId({
        location,
        unitId,
        subUnitId,
        commentId: id,
        fallbackId: fallbackEditorId,
    });

    const navigation = useReplyNavigation(scrollerRef, threadCommentEditorId);
    if (selectedReply && (!editorVisible || selectedReply.editorId !== threadCommentEditorId)) {
        setSelectedReply(undefined);
    }

    useEffect(() => {
        if (!selectedReply) {
            return;
        }
        // A collapsed thread mounts its rich-text editor after the reply action.
        const { user } = selectedReply;
        const frame = requestAnimationFrame(() => {
            editorRef.current?.reply(transformTextNodes2Document(user
                ? [
                    { type: 'mention', content: { id: user.userID, label: `@${user.name}` } },
                    { type: 'text', content: ' ' },
                ]
                : []));
        });
        return () => cancelAnimationFrame(frame);
    }, [selectedReply]);
    const title = `${displayRef ?? refStr ?? comments?.root.ref ?? ''}${subUnitName ? ' · ' : ''}${subUnitName}`;
    const resolveLabel = localeService.t<LocaleKey>(resolved
        ? 'thread-comment-ui.item.markUnresolved'
        : 'thread-comment-ui.item.markResolved');
    const deleteLabel = localeService.t<LocaleKey>('thread-comment-ui.item.delete');

    return (
        <div
            data-comment-thread-id={comments?.root.threadId}
            data-comment-active={showEdit}
            id={`${location}-${unitId}-${subUnitId}-${id}`}
            className={clsx(`
              univer-relative univer-box-border univer-rounded-md univer-bg-gray-0 univer-p-4 univer-text-gray-900
              dark:!univer-bg-gray-900 dark:!univer-text-gray-0
            `, borderClassName, {
                'univer-w-[278px]': !full,
                'univer-w-full': full,
                'univer-shadow': !resolved && (showHighlight || isHover || location === ThreadCommentTreeLocation.CELL),
            })}
            style={style}
            onClick={(event) => {
                const selection = event.currentTarget.ownerDocument.getSelection();
                if (selection && !selection.isCollapsed && selection.anchorNode && selection.focusNode &&
                    event.currentTarget.contains(selection.anchorNode) && event.currentTarget.contains(selection.focusNode)) {
                    return;
                }
                onClick?.();
            }}
            onMouseEnter={() => {
                onMouseEnter?.();
                setIsHover(true);
            }}
            onMouseLeave={() => {
                onMouseLeave?.();
                setIsHover(false);
            }}
        >
            {!resolved && showHighlight && (
                <div
                    className={`
                      univer-absolute univer-left-0 univer-right-0 univer-top-0 univer-h-1.5 univer-rounded-t-md
                      univer-bg-yellow-400
                    `}
                />
            )}
            <div
                className={`
                  univer-mb-4 univer-flex univer-flex-row univer-items-center univer-justify-between univer-text-sm
                  univer-leading-5
                `}
            >
                <div className="univer-flex univer-flex-1 univer-flex-row univer-items-center univer-overflow-hidden">
                    <div
                        className={`
                          univer-mr-2 univer-h-3.5 univer-w-[3px] univer-flex-shrink-0 univer-flex-grow-0
                          univer-rounded-sm univer-bg-yellow-500
                          rtl:univer-ml-2 rtl:univer-mr-0
                        `}
                    />
                    <Tooltip showIfEllipsis title={title}>
                        <span
                            className="univer-flex-1 univer-truncate"
                        >
                            {title}
                        </span>
                    </Tooltip>
                </div>
                {!!comments && (Header || canResolve || canDeleteRoot) && (
                    <div
                        className="univer-flex univer-flex-shrink-0 univer-flex-grow-0 univer-flex-row"
                        onClick={(event) => event.stopPropagation()}
                    >
                        {Header && (
                            <Header
                                unitId={unitId}
                                subUnitId={subUnitId}
                                threadId={comments.root.threadId}
                                commentId={comments.root.id}
                                onPrevious={props.onPrevious}
                                onNext={props.onNext}
                            />
                        )}
                        {canResolve
                            ? (
                                <Tooltip title={resolveLabel}>
                                    <button
                                        type="button"
                                        data-comment-resolve
                                        aria-label={resolveLabel}
                                        className={clsx(`
                                          univer-ml-1 univer-inline-flex univer-size-6 univer-cursor-pointer
                                          univer-items-center univer-justify-center univer-rounded-[3px] univer-border-0
                                          univer-bg-transparent univer-p-0 univer-text-base univer-text-inherit
                                          hover:univer-bg-gray-50
                                          rtl:univer-ml-0 rtl:univer-mr-1
                                          dark:hover:!univer-bg-gray-800
                                        `, {
                                            'univer-text-green-500': resolved,
                                        })}
                                        onClick={handleResolve}
                                    >
                                        {resolved ? <SuccessIcon /> : <SuccessOutlineIcon />}
                                    </button>
                                </Tooltip>
                            )
                            : null}
                        {canDeleteRoot && !Header
                            ? (
                                <Tooltip title={deleteLabel}>
                                    <button
                                        type="button"
                                        aria-label={deleteLabel}
                                        className={`
                                          univer-ml-1 univer-inline-flex univer-size-6 univer-cursor-pointer
                                          univer-items-center univer-justify-center univer-rounded-[3px] univer-border-0
                                          univer-bg-transparent univer-p-0 univer-text-base univer-text-inherit
                                          hover:univer-bg-gray-50
                                          rtl:univer-ml-0 rtl:univer-mr-1
                                          dark:hover:!univer-bg-gray-800
                                        `}
                                        onClick={handleDeleteRoot}
                                    >
                                        <DeleteIcon />
                                    </button>
                                </Tooltip>
                            )
                            : null}
                    </div>
                )}
            </div>
            <div
                ref={scrollerRef}
                className={clsx(
                    'univer-max-h-80 univer-overflow-y-auto univer-overflow-x-hidden',
                    scrollbarClassName,
                    location === ThreadCommentTreeLocation.PANEL && '-univer-mx-4 univer-px-4'
                )}
            >
                {renderComments.map(
                    (item) => (
                        <ThreadCommentItem
                            unitId={unitId}
                            subUnitId={subUnitId}
                            item={item}
                            hideReply={Boolean(editingId)}
                            replyTarget={item.replyToCommentId ? commentsById.get(item.replyToCommentId) : undefined}
                            key={item.id}
                            highlighted={navigation.highlight?.id === item.id}
                            onLocate={navigation.locate}
                            onReturn={navigation.back?.id === item.id && navigation.back.origin.isConnected ? navigation.goBack : undefined}
                            isRoot={item.id === comments?.root.id}
                            editing={editingId === item.id}
                            resolved={comments?.root.resolved}
                            type={type}
                            threadCommentEditorId={threadCommentEditorId}
                            DropdownComponent={DropdownComponent}
                            EditorComponent={EditorComponent}
                            onClose={onClose}
                            onEditingChange={(editing) => {
                                if (editing) {
                                    setEditingId(item.id);
                                } else {
                                    setEditingId('');
                                }
                            }}
                            onReply={(user) => setSelectedReply({ id: item.id, editorId: threadCommentEditorId, user })}
                            onDeleteComment={onDeleteComment}
                            onAfterDeleteComment={onAfterDeleteComment}
                        />
                    )
                )}
            </div>
            {editorVisible && (
                <div key={threadCommentEditorId} ref={composerRef}>
                    {selectedReply && (
                        <ReplyPreview
                            id={selectedReply.id}
                            onLocate={navigation.locate}
                            target={commentsById.get(selectedReply.id)}
                            onClear={() => {
                                setSelectedReply(undefined);
                                editorRef.current?.reply(transformTextNodes2Document([]));
                            }}
                        />
                    )}
                    <EditorComponent
                        key={`${threadCommentEditorId}-${autoFocus}`}
                        threadId={comments?.root.threadId}
                        ref={editorRef}
                        isNewThread={!comments}
                        type={type}
                        unitId={unitId}
                        subUnitId={subUnitId}
                        editorId={threadCommentEditorId}
                        onSave={async ({ text, attachments }, isCurrentDraft) => {
                            const composer = composerRef.current;
                            const created = new Date();
                            const comment: IThreadComment = {
                                text,
                                attachments,
                                dT: getDT(created),
                                createTimestamp: created.getTime(),
                                id: generateRandomId(),
                                ref: refStr!,
                                personId: currentUser?.userID ?? '',
                                parentId: comments?.root.id,
                                replyToCommentId: selectedReply?.id,
                                unitId,
                                subUnitId,
                                threadId: comments?.root.threadId ?? '',
                            };

                            const handled = await onAddComment?.(comment) === false;
                            const success = handled || await commandService.executeCommand(
                                AddCommentCommand.id,
                                {
                                    unitId,
                                    subUnitId,
                                    comment,
                                } as IAddCommentCommandParams
                            );
                            // A different draft may have opened while the host or data source saved this one.
                            if (success && composer && composer === composerRef.current && isCurrentDraft?.() !== false) {
                                setSelectedReply((current) => current === selectedReply ? undefined : current);
                                if (!handled && scrollerRef.current) {
                                    scrollerRef.current.scrollTop = scrollerRef.current.scrollHeight;
                                }
                                if (!comments) {
                                    onClose?.();
                                }
                            }
                            return success;
                        }}
                        autoFocus={autoFocus || (!comments)}
                        onCancel={() => {
                            setSelectedReply(undefined);
                            if (!comments) {
                                onClose?.();
                            }
                        }}
                    />
                </div>
            )}
        </div>
    );
};
