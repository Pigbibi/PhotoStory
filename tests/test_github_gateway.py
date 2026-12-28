"""Exercise the gateway wire format and run outcomes without a network."""

import base64
import io
import json
import os
from pathlib import Path
import sys
import tempfile
import unittest
import urllib.error
from contextlib import redirect_stdout
from unittest.mock import MagicMock, patch

from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
import auto_publish
import auto_review
import github_gateway as gateway
import process_batch as batch
import qualify_gateway

ENV = {'AI_GATEWAY_URL': 'https://gateway.invalid/', 'AI_GATEWAY_TOKEN': 'synthetic'}
SCHEMA = batch.obj({'score': {'type': 'integer', 'minimum': 0, 'maximum': 10}})


def response(body, status=200):
    reply = io.BytesIO(body)
    reply.status = status
    reply.headers = {}
    return reply


def completion(value, finish='stop'):
    choice = {'message': {'content': json.dumps(value)}, 'finish_reason': finish}
    return response(json.dumps({'choices': [choice]}).encode())


def error(status, kind):
    data = {'error': {'type': kind, 'message': 'PRIVATE'}}
    return urllib.error.HTTPError(
        'https://gateway.invalid', status, 'PRIVATE', {}, io.BytesIO(json.dumps(data).encode())
    )


class GatewayTests(unittest.TestCase):
    def setUp(self):
        self.cwd = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.enterContext(patch.dict(os.environ, ENV, clear=True))
        self.http = self.enterContext(patch('urllib.request.OpenerDirector.open'))
        self.client = gateway.GatewayClient()
        self.image = self.cwd / 'fixture.jpg'
        Image.new('RGB', (32, 32), 'blue').save(self.image)

    def screen(self):
        return self.client.stage_gateway('screen')('screen', [{'id': 'a'}], [self.image], SCHEMA, self.cwd)

    def assert_closed(self, schema):
        if isinstance(schema, list):
            for item in schema:
                self.assert_closed(item)
        if isinstance(schema, dict):
            if schema.get('type') == 'object':
                self.assertIs(schema['additionalProperties'], False)
            for item in schema.values():
                self.assert_closed(item)

    def test_six_stage_requests_use_one_gateway_and_production_schemas(self):
        expected = {
            'screen': 'vision',
            'group': 'quality_text',
            'cross_review': 'vision',
            'labels': 'quality_text',
            'strict_review': 'vision',
            'publication': 'vision',
        }
        values = {
            'screen': {'photos': []},
            'group': {'drafts': []},
            'cross_review': {'checks': []},
            'labels': {'labels': []},
        }
        for stage, scenario in expected.items():
            with self.subTest(stage=stage):
                prompt, schema, records, has_image = qualify_gateway.qualification_contract(stage)
                value = values.get(stage, dict.fromkeys(auto_review.FIELDS, False))
                self.http.return_value = completion(value)
                paths = [self.image] if has_image else []
                self.assertEqual(
                    self.client.stage_gateway(stage)(prompt, records, paths, schema, self.cwd), value
                )
                request = self.http.call_args.args[0]
                self.assertEqual(request.full_url, 'https://gateway.invalid/v1/chat/completions')
                self.assertEqual(request.method, 'POST')
                self.assertEqual(request.get_header('Authorization'), 'Bearer synthetic')
                body = json.loads(request.data)
                self.assertEqual(body['model'], scenario)
                self.assertIs(body['stream'], False)
                fmt = body['response_format']
                self.assertEqual(fmt['type'], 'json_schema')
                self.assertEqual(fmt['json_schema']['name'], stage)
                self.assertIs(fmt['json_schema']['strict'], True)
                self.assert_closed(fmt['json_schema']['schema'])
                (message,) = body['messages']
                self.assertEqual(message['role'], 'user')
                text, *parts = message['content']
                self.assertEqual(text['type'], 'text')
                self.assertIn('synthetic', text['text'])
                self.assertNotIn(str(self.cwd), text['text'])
                self.assertEqual(len(parts), int(has_image))
                if has_image:
                    data = base64.b64encode(self.image.read_bytes()).decode()
                    self.assertEqual(
                        parts, [{'type': 'image_url', 'image_url': {'url': 'data:image/jpeg;base64,' + data}}]
                    )
        self.assertEqual(self.http.call_count, 6)

    def test_ranges_are_enforced_locally_and_incomplete_output_fails(self):
        for reply in (
            completion({'score': 11}),
            completion({'score': 2, 'extra': True}),
            completion({'score': 1}, 'length'),
            response(b'not-json'),
            response(b'{"choices":[],"choices":[]}'),
            response(b'{"choices":[]}'),
            response(b' ' * (gateway.MAX_RESPONSE_BYTES + 1)),
            response(b'{}', 302),
        ):
            self.http.return_value = reply
            with self.assertRaises(gateway.GatewayError):
                self.screen()
        self.http.return_value = completion({'score': 10})
        self.assertEqual(self.screen(), {'score': 10})

    def test_only_quota_skips_and_no_error_is_retried_or_disclosed(self):
        for status, kind in (
            (429, 'quota_exhausted'),
            (429, 'rate_limited'),
            (503, 'upstream_rate_limited'),
            (502, 'upstream_unavailable'),
            (401, 'unauthorized'),
        ):
            with self.subTest(status=status, kind=kind):
                self.http.reset_mock()
                self.http.side_effect = error(status, kind)
                with self.assertRaises(gateway.GatewayError) as caught:
                    self.screen()
                self.assertEqual(
                    isinstance(caught.exception, gateway.QuotaExhausted), kind == 'quota_exhausted'
                )
                self.assertNotIn('PRIVATE', str(caught.exception))
                self.http.assert_called_once()
        self.http.reset_mock()
        self.http.side_effect = TimeoutError('PRIVATE')
        with self.assertRaisesRegex(gateway.GatewayError, '^gateway_timeout$'):
            self.screen()
        self.http.assert_called_once()

    def test_missing_config_and_invalid_images_stop_before_io(self):
        for env in (
            {},
            {'AI_GATEWAY_URL': ENV['AI_GATEWAY_URL']},
            {**ENV, 'AI_GATEWAY_URL': 'http://gateway.invalid'},
        ):
            with patch.dict(os.environ, env, clear=True), self.assertRaises(gateway.GatewayError):
                batch.run()
        link = self.cwd / 'link.jpg'
        link.symlink_to(self.image)
        with self.assertRaises(gateway.GatewayError):
            self.client.stage_gateway('screen')('p', [{'id': 'a'}], [link], SCHEMA, self.cwd)
        self.image.write_bytes(b'not an image')
        with self.assertRaises(gateway.GatewayError):
            self.screen()
        self.http.assert_not_called()

    def test_qualification_stops_on_quota_and_fails_other_errors(self):
        os.environ['QUALIFICATION_STAGE'] = 'all'
        self.http.side_effect = error(429, 'quota_exhausted')
        with redirect_stdout(io.StringIO()) as output:
            qualify_gateway.main()
        self.assertEqual(output.getvalue(), '')
        self.http.assert_called_once()
        self.http.side_effect = error(502, 'upstream_unavailable')
        with self.assertRaises(gateway.GatewayError):
            qualify_gateway.main()

    def _batch_fixture(self):
        inventory = MagicMock()
        inventory.scan.return_value = True
        inventory.stage_batch.return_value = 'batch'
        inventory.progress.return_value = {'processed': 0, 'total': 1, 'batches': 0, 'analyzed': 0}
        photo = {'id': 'a', 'captured': '2026-01-01', 'area': None}
        inventory.next_batch.return_value = [photo]
        source = {'pipeline': 2, 'maxPhotos': 1, 'accessToken': 'synthetic'}
        job = batch.Batch('https://worker.invalid', 'synthetic', self.cwd, None)
        self.enterContext(patch('inventory.Inventory', return_value=inventory))
        previews = [(photo, self.image.read_bytes(), {})]
        self.enterContext(patch.object(batch, '_previews', return_value=(previews, {})))
        worker = self.enterContext(patch.object(batch, 'request', side_effect=[json.dumps(source), '{}']))
        return job, inventory, worker

    def test_quota_keeps_photos_pending_and_releases_the_lease(self):
        job, inventory, worker = self._batch_fixture()
        self.http.side_effect = error(429, 'quota_exhausted')
        with redirect_stdout(io.StringIO()) as log:
            job.run({'jobId': 'job', 'lease': 'lease'}, self.client.stage_gateway)
        self.assertEqual(log.getvalue(), '')
        self.http.assert_called_once()
        inventory.set.assert_called_once_with('inflight', None)
        inventory.save_screening.assert_not_called()
        inventory.close.assert_called_once()
        self.assertEqual(worker.call_count, 2)
        self.assertTrue(worker.call_args.args[0].endswith('/internal/checkpoint'))
        self.assertEqual(worker.call_args.kwargs['body']['progress']['processed'], 0)

    def test_upstream_rate_limit_fails_the_batch_without_leaking_the_response(self):
        job, inventory, worker = self._batch_fixture()
        self.http.side_effect = error(503, 'upstream_rate_limited')
        with redirect_stdout(io.StringIO()) as log, self.assertRaises(batch.Stop):
            job.run({'jobId': 'job', 'lease': 'lease'}, self.client.stage_gateway)
        self.http.assert_called_once()
        inventory.save_screening.assert_not_called()
        self.assertTrue(worker.call_args.args[0].endswith('/internal/fail'))
        self.assertEqual(worker.call_args.kwargs['body']['reason'], 'gateway_failed')
        self.assertNotIn('PRIVATE', log.getvalue())

    def test_publication_quota_cannot_begin_or_reject(self):
        draft = {'id': 'd', 'version': 1, 'aspect': '3:2', 'photos': [{'id': 'p', 'frame': {}}]}
        candidate = {'draft': draft, 'publication': {'id': 'p', 'status': 'prepared'}}
        worker = MagicMock(return_value=candidate)
        self.http.side_effect = error(429, 'quota_exhausted')
        with patch.object(auto_publish, 'render', return_value=self.image.read_bytes()):
            self.assertTrue(
                auto_publish.tick(
                    worker, lambda *args: self.image.read_bytes(), self.client.stage_gateway('publication')
                )
            )
        self.assertEqual([call.args[1]['action'] for call in worker.call_args_list], ['candidate', 'upload'])
        self.http.assert_called_once()

    def test_timer_runs_obey_the_processor_switch(self):
        workflow = (Path(__file__).parents[1] / '.github/workflows/processor.yml').read_text()
        job = workflow.split('\n  process:\n')[1].split('\n  gateway_qualification:\n')[0]
        self.assertIn(
            "((github.event_name == 'workflow_dispatch' && inputs.as_schedule != true)"
            " || vars.PHOTOSTORY_PROCESSOR_ENABLED == 'true')",
            job,
        )

    def test_qualification_job_is_isolated_from_business_data(self):
        workflow = (Path(__file__).parents[1] / '.github/workflows/processor.yml').read_text()
        job = workflow.split('\n  gateway_qualification:\n')[1]
        self.assertNotIn('secrets.', job)
        self.assertNotIn('process_batch.py', job)
        self.assertLess(job.index('/gateway-token@'), job.index('scripts/qualify_gateway.py'))
