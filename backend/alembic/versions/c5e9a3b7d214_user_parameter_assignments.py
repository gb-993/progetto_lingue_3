"""assegnazione dei parametri ai linguisti

Revision ID: c5e9a3b7d214
Revises: b4d8f2a6c913
Create Date: 2026-11-20 12:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'c5e9a3b7d214'
down_revision: Union[str, Sequence[str], None] = 'b4d8f2a6c913'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        'user_parameter_assignments',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('user_id', sa.Integer(), nullable=False),
        sa.Column('parameter_id', sa.String(length=10), nullable=False),
        sa.ForeignKeyConstraint(['user_id'], ['users.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['parameter_id'], ['parameter_defs.id'], onupdate='CASCADE', ondelete='CASCADE'),
        sa.UniqueConstraint('user_id', 'parameter_id', name='uq_user_parameter_assignment'),
    )
    op.create_index(op.f('ix_user_parameter_assignments_user_id'), 'user_parameter_assignments', ['user_id'])
    op.create_index(op.f('ix_user_parameter_assignments_parameter_id'), 'user_parameter_assignments', ['parameter_id'])


def downgrade() -> None:
    op.drop_index(op.f('ix_user_parameter_assignments_parameter_id'), table_name='user_parameter_assignments')
    op.drop_index(op.f('ix_user_parameter_assignments_user_id'), table_name='user_parameter_assignments')
    op.drop_table('user_parameter_assignments')
