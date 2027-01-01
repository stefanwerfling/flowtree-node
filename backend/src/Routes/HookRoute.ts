// New: webhook calls /hook/<workflow>/<path> without login (E1 of flowtree docs/entries-roadmap.md)
import {DefaultRoute, Logger} from '@stefanwerfling/figtree';
import express, {type Request, type Response, type Router} from 'express';
import {WebhookService} from '../Services/WebhookService.js';

/**
 * HookRoute - calls of Webhook entries: any method on `/hook/<workflow>/<path>`, no session (auth by the credential
 * of the hook). JSON and form bodies are parsed by the server, text / XML bodies here. Not below /json/, so the
 * rate limit of the API does not apply; WebhookService has its own per hook.
 */
export class HookRoute extends DefaultRoute {

    /**
     * Base path.
     */
    public static readonly BASE = '/hook';

    /**
     * Max. size of a text body.
     */
    public static readonly TEXT_LIMIT = '1mb';

    public getExpressRouter(): Router {
        const text = express.text({type: ['text/*', 'application/xml'], limit: HookRoute.TEXT_LIMIT});

        this._routes.all(`${HookRoute.BASE}/:workflow/*path`, text, async(req: Request, res: Response): Promise<void> => {
            const segments = req.params.path as unknown;
            const path = Array.isArray(segments) ? segments.join('/') : String(segments ?? '');

            try {
                const answer = await WebhookService.getInstance().call({
                    workflow: String(req.params.workflow),
                    path: path,
                    method: req.method,
                    headers: req.headers,
                    query: {...req.query as Record<string, unknown>},
                    body: req.body as unknown
                });

                res.status(answer.status);

                for (const [name, value] of Object.entries(answer.headers)) {
                    res.setHeader(name, value);
                }

                if (typeof answer.body === 'string') {
                    if (res.getHeader('content-type') === undefined) {
                        res.type('text/plain');
                    }

                    res.send(answer.body);
                } else {
                    res.json(answer.body ?? null);
                }
            } catch (e) {
                Logger.getLogger().error(`HookRoute: ${e instanceof Error ? e.message : String(e)}`);
                res.status(500).json({message: 'internal error'});
            }
        });

        return super.getExpressRouter();
    }

}