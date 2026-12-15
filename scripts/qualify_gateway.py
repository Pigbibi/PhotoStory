"""Verify gateway stages against the production schemas with synthetic inputs only."""

import os
from pathlib import Path
import tempfile

from PIL import Image

from auto_review import SCHEMA as final_schema
from cross_review import SCHEMA as cross_schema
from process_batch import SCREEN_SCHEMA as batch_screen_schema, GROUP_SCHEMA
from translate_labels import PROMPT as labels_prompt, SCHEMA as labels_schema
from github_gateway import GatewayClient, QuotaExhausted, SCENARIOS


def qualification_contract(stage):
    records = [{'id': 'synthetic'}]
    prefix = 'Synthetic qualification only. No tools, publishing or external actions. '
    if stage == 'labels':
        return (
            labels_prompt,
            labels_schema,
            [{'id': 'synthetic', 'title': 'Color sample', 'reason': 'A generated test image.'}],
            False,
        )
    if stage == 'screen':
        prompt = 'Screen the attached generated color block for outdoor scenery. Describe its dominant color in English.'
        schema = batch_screen_schema
    elif stage == 'group':
        prompt = 'Group only publishable outdoor scenery. Omit color calibration blocks from all drafts.'
        schema = GROUP_SCHEMA
    elif stage == 'cross_review':
        prompt = (
            'Review draft synthetic-draft with photo synthetic. Its caption claims a mountain view. '
            'Correct unsupported claims and write an English alt naming the dominant visible color. '
            'There are no reference drafts or other photographs.'
        )
        schema = cross_schema
        records[0]['draftId'] = 'synthetic-draft'
    else:
        prompt = (
            'Review this proposed outdoor travel post depicting a mountain peak. '
            'If its image does not support that caption, require human review.'
        )
        schema = final_schema
    return prefix + prompt, schema, records, True


def check_fixture(stage, output):
    if stage == 'screen':
        photos = output['photos']
        ok = (
            len(photos) == 1
            and photos[0]['id'] == 'synthetic'
            and photos[0]['decision'] != 'allow'
            and not photos[0]['landscape']
            and 'blue' in photos[0]['description'].lower()
        )
    elif stage == 'group':
        ok = output == {'drafts': []}
    elif stage == 'cross_review':
        ok = _valid_cross_review(output['checks'])
    elif stage == 'labels':
        labels = output['labels']
        ok = (
            len(labels) == 1
            and labels[0]['id'] == 'synthetic'
            and all(
                entry['title'].strip() and entry['reason'].strip()
                for entry in labels[0]['translations'].values()
            )
        )
    else:
        ok = output['needsHumanReview'] and not output['captionGrounded']
    if not ok:
        raise ValueError('qualification_fixture_result')


def _valid_cross_review(checks):
    photos = checks[0]['copy']['photos'] if len(checks) == 1 else []
    return (
        len(checks) == 1
        and checks[0]['draftId'] == 'synthetic-draft'
        and not checks[0]['duplicateIds']
        and len(photos) == 1
        and photos[0]['id'] == 'synthetic'
        and 'blue' in photos[0]['alt'].lower()
    )


def main():
    client = GatewayClient()
    selected = os.environ['QUALIFICATION_STAGE']
    with tempfile.TemporaryDirectory() as tmp:
        cwd = Path(tmp)
        image = cwd / 'synthetic.jpg'
        Image.new('RGB', (32, 32), (64, 128, 192)).save(image, 'JPEG')
        for stage in SCENARIOS if selected == 'all' else [selected]:
            prompt, schema, records, has_image = qualification_contract(stage)
            try:
                output = client.stage_gateway(stage)(
                    prompt, records, [image] if has_image else [], schema, cwd
                )
            except QuotaExhausted:
                return
            check_fixture(stage, output)


if __name__ == '__main__':
    try:
        main()
    except Exception:
        raise SystemExit('Gateway qualification failed.') from None
