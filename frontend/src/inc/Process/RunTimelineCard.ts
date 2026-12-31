import {ButtonClass2, ButtonDefault2, Card2, CardBodyType2} from 'bambooo';
import type {ProcessState} from '@stefanwerfling/flowtree/schemas';
import {RunTimeline, RunTimelineLayout, type RunStep} from 'jsngraph/chart';
import {type WorkflowEditor, WorkflowReplay, WorkflowRun} from 'jsngraph/workflow';
import {I18n} from '../I18n/I18n';
import {Html} from '../Utils/Html';
import {RunSteps} from './RunSteps';

/**
 * Run timeline of the process detail: the trace as a jsNGraph RunTimeline (a lane per token, idle gaps over
 * MAX_GAP squeezed) and a replay of the run in the graph (WorkflowReplay, its control bar in the editor). The timeline
 * cursor follows the replay; a click beside the bars seeks, a click on a step selects its entry.
 */
export class RunTimelineCard {

    /**
     * Idle gaps longer than this (ms) are cut.
     */
    public static readonly MAX_GAP = 1500;

    /**
     * Lanes shown without shrinking.
     */
    public static readonly MAX_LANES = 12;

    /**
     * Card.
     * @protected
     */
    protected _card: Card2;

    /**
     * Timeline (null without trace).
     * @protected
     */
    protected _timeline: RunTimeline | null = null;

    /**
     * Timeline box.
     * @protected
     */
    protected _box: JQuery;

    /**
     * Empty text.
     * @protected
     */
    protected _empty: JQuery;

    /**
     * Running replay.
     * @protected
     */
    protected _replay: WorkflowReplay | null = null;

    /**
     * Steps shown (squeezed).
     * @protected
     */
    protected _steps: RunStep[] = [];

    /**
     * Replay button.
     * @protected
     */
    protected _replayButton: ButtonDefault2;

    /**
     * Constructor.
     * @param {JQuery} column
     * @param {Function} _editor current graph editor (null while there is none)
     * @param {Function} _onSelect an entry was picked on the timeline
     * @param {Function} _onReplayEnd the replay closed (restore the live status)
     */
    public constructor(
        column: JQuery,
        protected readonly _editor: () => WorkflowEditor | null,
        protected readonly _onSelect: (entry: string) => void,
        protected readonly _onReplayEnd: () => void
    ) {
        this._card = new Card2({title: I18n.t('Run timeline'), bodyType: CardBodyType2.none});
        this._card.appendTo(column);

        this._replayButton = new ButtonDefault2({title: I18n.t('Replay in the graph'), icon: 'fa-play', btnClass: ButtonClass2.tool});
        this._replayButton.setOnClickFn((): void => {
            this.replay(0);
        });
        this._replayButton.appendTo(this._card.getToolsElement());

        this._box = jQuery('<div class="px-2 pt-2"/>').appendTo(this._card.getBodyElement());
        this._empty = Html.muted(I18n.t('No trace recorded.')).addClass('d-block p-3').appendTo(this._card.getBodyElement());
    }

    /**
     * A replay is running (the graph shows its picture, not the live status).
     * @returns {boolean}
     */
    public isReplaying(): boolean {
        return this._replay !== null;
    }

    /**
     * New process state.
     * @param {ProcessState} state
     * @param {Function} name label of an entry
     */
    public update(state: ProcessState, name: (entry: string) => string): void {
        const squeezed = RunTimelineLayout.squeeze(RunSteps.of(state, name), RunTimelineCard.MAX_GAP);

        this._steps = squeezed.steps;

        const empty = this._steps.length === 0;

        this._empty.toggleClass('d-none', !empty);
        this._box.toggleClass('d-none', empty);
        this._replayButton.getElement().toggleClass('d-none', empty);

        if (empty) {
            return;
        }

        const lanes = RunTimelineLayout.lanes(this._steps);

        this._box.css('height', `${RunTimeline.heightFor(Math.min(lanes.length, RunTimelineCard.MAX_LANES))}px`);

        if (this._timeline === null) {
            this._timeline = new RunTimeline(this._box.get(0) as HTMLElement, {
                theme: jQuery('html').attr('data-bs-theme') === 'dark' ? 'dark' : 'light',
                laneLabel: (lane: string): string => I18n.t('Token %d', this._lanes().indexOf(lane) + 1)
            });

            this._timeline.on('stepClick', (e): void => {
                this._onSelect(e.step.node);

                if (this._replay !== null) {
                    this._replay.seek(e.step.end);
                }
            });

            this._timeline.on('seek', (e): void => {
                this.replay(e.time);
            });
        }

        this._timeline.setSteps(this._steps, squeezed.breaks);
    }

    /**
     * Lanes of the steps shown.
     * @returns {string[]}
     * @protected
     */
    protected _lanes(): string[] {
        return this._timeline?.getLanes() ?? [];
    }

    /**
     * Replay the run in the graph from a time (an existing replay seeks).
     * @param {number} time
     */
    public replay(time: number): void {
        if (this._replay !== null) {
            this._replay.seek(time);
            return;
        }

        const editor = this._editor();

        if (editor === null || this._steps.length === 0) {
            return;
        }

        const events = WorkflowRun.fromSteps(this._steps.filter((s: RunStep): boolean => editor.getNode(s.node) !== undefined), 0);
        const replay = new WorkflowReplay(editor, events, {controls: true});

        replay.on('time', (e): void => {
            this._timeline?.setTime(e.time);
        });

        replay.on('close', (): void => {
            this._replay = null;
            this._timeline?.setTime(null);
            this._onReplayEnd();
        });

        this._replay = replay;
        replay.seek(time);

        if (time === 0) {
            replay.play();
        }
    }

    /**
     * Stop a replay and drop the timeline.
     */
    public destroy(): void {
        this._replay?.destroy();
        this._replay = null;
        this._timeline?.destroy();
        this._timeline = null;
    }

}